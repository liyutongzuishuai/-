#!/usr/bin/env python3
"""
Tiny SOCKS5 server for the host side.

The WayDroid container can reach host ports on 192.168.240.1 but cannot reach
the internet (its NAT is broken). This runs on the host, where DNS and egress
work, and lets the container tunnel through it.
"""
import socket
import struct
import threading
import select
import sys

PORT = 1080
BUF = 65536


def pipe(a, b):
    try:
        while True:
            r, _, _ = select.select([a, b], [], [], 120)
            if not r:
                break
            for s in r:
                try:
                    data = s.recv(BUF)
                except OSError:
                    return
                if not data:
                    return
                (b if s is a else a).sendall(data)
    except Exception:
        pass
    finally:
        for s in (a, b):
            try:
                s.close()
            except Exception:
                pass


def handle(client):
    try:
        client.settimeout(30)
        hdr = client.recv(2)
        if not hdr or len(hdr) < 2 or hdr[0] != 5:
            client.close()
            return
        nm = hdr[1]
        if nm:
            client.recv(nm)
        client.sendall(b"\x05\x00")  # no auth

        req = client.recv(4)
        if len(req) < 4 or req[1] != 1:  # only CONNECT
            client.sendall(b"\x05\x07\x00\x01\x00\x00\x00\x00\x00\x00")
            client.close()
            return
        atyp = req[3]
        if atyp == 1:
            host = socket.inet_ntoa(client.recv(4))
        elif atyp == 3:
            ln = client.recv(1)[0]
            host = client.recv(ln).decode("ascii", "ignore")
        else:  # ipv6
            host = socket.inet_ntop(socket.AF_INET6, client.recv(16))
        port = struct.unpack("!H", client.recv(2))[0]

        try:
            upstream = socket.create_connection((host, port), timeout=20)
        except Exception as e:
            sys.stderr.write(f"connect {host}:{port} failed: {e}\n")
            sys.stderr.flush()
            client.sendall(b"\x05\x05\x00\x01\x00\x00\x00\x00\x00\x00")
            client.close()
            return

        client.sendall(b"\x05\x00\x00\x01" + b"\x00" * 6)
        client.settimeout(None)
        pipe(client, upstream)
    except Exception:
        try:
            client.close()
        except Exception:
            pass


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", PORT))
    srv.listen(128)
    sys.stderr.write(f"socks5 listening on {PORT}\n")
    sys.stderr.flush()
    while True:
        c, _ = srv.accept()
        threading.Thread(target=handle, args=(c,), daemon=True).start()


if __name__ == "__main__":
    main()
