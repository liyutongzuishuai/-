#!/usr/bin/env python3
"""SNI-based TCP passthrough proxy.

Listens on 0.0.0.0:443. For each connection, peeks at the TLS ClientHello
to read the SNI hostname, resolves it on the host (which has working DNS),
then pipes bytes between client and the real server.

The container cannot reach the internet (its NAT is broken) but it CAN reach
192.168.240.1, so pointing bilibili's domains at that IP in /etc/hosts makes
its HTTPS traffic flow through here.
"""
import socket
import struct
import threading
import sys

LISTEN_PORT = 443
BUF = 65536


def read_client_hello_sni(sock):
    """Read enough of the TLS ClientHello to extract the SNI hostname."""
    data = b""
    # TLS record header is 5 bytes; handshake then follows.
    while len(data) < 5:
        chunk = sock.recv(5 - len(data))
        if not chunk:
            return None, data
        data += chunk
    if data[0] != 0x16:  # not a handshake
        return None, data
    rec_len = struct.unpack("!H", data[3:5])[0]
    while len(data) < 5 + rec_len:
        chunk = sock.recv(5 + rec_len - len(data))
        if not chunk:
            return None, data
        data += chunk
    try:
        payload = data[5:]
        pos = 0
        # handshake header: type(1) length(3)
        hs_type = payload[pos]
        if hs_type != 0x01:  # not ClientHello
            return None, data
        pos += 4
        pos += 2 + 32  # version + random
        sid_len = payload[pos]
        pos += 1 + sid_len
        cs_len = struct.unpack("!H", payload[pos:pos + 2])[0]
        pos += 2 + cs_len
        cm_len = payload[pos]
        pos += 1 + cm_len
        ext_total = struct.unpack("!H", payload[pos:pos + 2])[0]
        pos += 2
        end = pos + ext_total
        while pos + 4 <= end:
            etype = struct.unpack("!H", payload[pos:pos + 2])[0]
            elen = struct.unpack("!H", payload[pos + 2:pos + 4])[0]
            pos += 4
            if etype == 0x00:  # server_name
                spos = pos + 2  # skip server_name list length
                nametype = payload[spos]
                spos += 1
                nlen = struct.unpack("!H", payload[spos:spos + 2])[0]
                spos += 2
                if nametype == 0:
                    return payload[spos:spos + nlen].decode("ascii", "ignore"), data
            pos += elen
    except Exception:
        pass
    return None, data


def pipe(a, b):
    try:
        while True:
            chunk = a.recv(BUF)
            if not chunk:
                break
            b.sendall(chunk)
    except Exception:
        pass
    finally:
        for s in (a, b):
            try:
                s.close()
            except Exception:
                pass


def handle(client):
    sni, initial = read_client_hello_sni(client)
    if not sni:
        client.close()
        return
    try:
        upstream = socket.create_connection((sni, 443), timeout=15)
    except Exception as e:
        sys.stderr.write(f"connect {sni} failed: {e}\n")
        client.close()
        return
    if initial:
        upstream.sendall(initial)
    t = threading.Thread(target=pipe, args=(upstream, client), daemon=True)
    t.start()
    pipe(client, upstream)


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", LISTEN_PORT))
    srv.listen(128)
    sys.stderr.write("sni proxy listening on 443\n")
    sys.stderr.flush()
    while True:
        c, _ = srv.accept()
        threading.Thread(target=handle, args=(c,), daemon=True).start()


if __name__ == "__main__":
    main()
