import http.server, socketserver, urllib.request, urllib.error, socket, sys, select
class Handler(http.server.BaseHTTPRequestHandler):
    def _forward(self, method, body=None):
        url = self.path
        req = urllib.request.Request(url, data=body, method=method)
        for k, v in self.headers.items():
            if k.lower() not in ('connection', 'proxy-connection', 'keep-alive', 'transfer-encoding', 'te', 'trailers', 'upgrade', 'proxy-authorization'):
                req.add_header(k, v)
        try:
            r = urllib.request.urlopen(req, timeout=30)
            self.send_response(r.status)
            for k, v in r.headers.items():
                if k.lower() not in ('transfer-encoding', 'connection', 'keep-alive'):
                    self.send_header(k, v)
            self.end_headers()
            while True:
                chunk = r.read(65536)
                if not chunk: break
                self.wfile.write(chunk)
        except urllib.error.HTTPError as e:
            self.send_response(e.code)
            for k, v in e.headers.items():
                if k.lower() not in ('transfer-encoding', 'connection'):
                    self.send_header(k, v)
            self.end_headers(); self.wfile.write(e.read())
        except Exception as e:
            try:
                self.send_response(502); self.end_headers(); self.wfile.write(str(e).encode())
            except Exception: pass
    def do_GET(self): self._forward('GET')
    def do_POST(self):
        n = int(self.headers.get('content-length', 0) or 0)
        self._forward('POST', self.rfile.read(n) if n else None)
    def do_HEAD(self): self._forward('HEAD')
    def do_PUT(self):
        n = int(self.headers.get('content-length', 0) or 0)
        self._forward('PUT', self.rfile.read(n) if n else None)
    def do_CONNECT(self):
        host, _, port = self.path.partition(':')
        try:
            sock = socket.create_connection((host, int(port)), timeout=20)
            self.send_response(200, 'Connection established'); self.end_headers()
            self.connection.setblocking(False); sock.setblocking(False)
            socks = [self.connection, sock]
            while True:
                r, _, _ = select.select(socks, [], [], 60)
                if not r: break
                for s in r:
                    data = s.recv(65536)
                    if not data: return
                    (sock if s is self.connection else self.connection).sendall(data)
        except Exception:
            try: self.send_response(502); self.end_headers()
            except Exception: pass
    def log_message(self, fmt, *args): pass
class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True
Server(('0.0.0.0', 8899), Handler).serve_forever()
