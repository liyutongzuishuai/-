/**
 * Minimal tun2socks for the WayDroid container.
 *
 * The container can reach the host (192.168.240.1) but has no working NAT to
 * the internet. This reads IPv4/TCP packets from a TUN device, opens a SOCKS5
 * CONNECT through the host proxy, and relays the stream.
 *
 * Only TCP over IPv4 is handled -- enough for bilibili's HTTP(S) traffic.
 *
 * Build:  gcc -O2 -static -o tun2socks tun2socks.c
 * Run:    ip tuntap add dev tun9 mode tun; ip addr add 10.8.0.1/24 dev tun9;
 *         ip link set tun9 up; ip route replace default dev tun9
 *         ./tun2socks tun9 192.168.240.1 1080
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/if.h>
#include <linux/if_tun.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>

#define MTU 1500
#define MAX_FLOWS 1024

/* --------------- checksums --------------- */
static uint16_t csum(uint16_t *buf, int nwords) {
    uint32_t sum = 0;
    for (int i = 0; i < nwords; i++) sum += buf[i];
    while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
    return (uint16_t)~sum;
}

static uint16_t tcp_csum(uint32_t saddr, uint32_t daddr, uint8_t *tcp, int len) {
    uint32_t sum = 0;
    sum += (saddr >> 16) & 0xffff;
    sum += saddr & 0xffff;
    sum += (daddr >> 16) & 0xffff;
    sum += daddr & 0xffff;
    sum += htons(IPPROTO_TCP);
    sum += htons(len);
    uint16_t *w = (uint16_t *)tcp;
    while (len > 1) { sum += *w++; len -= 2; }
    if (len == 1) sum += *(uint8_t *)w;
    while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
    return (uint16_t)~sum;
}

/* --------------- tun --------------- */
static int tun_open(const char *name) {
    struct ifreq ifr;
    int fd = open("/dev/net/tun", O_RDWR);
    if (fd < 0) { perror("open /dev/net/tun"); return -1; }
    memset(&ifr, 0, sizeof(ifr));
    ifr.ifr_flags = IFF_TUN | IFF_NO_PI;
    strncpy(ifr.ifr_name, name, IFNAMSIZ - 1);
    if (ioctl(fd, TUNSETIFF, &ifr) < 0) { perror("TUNSETIFF"); close(fd); return -1; }
    return fd;
}

static int tun_write(int fd, uint8_t *pkt, int len) {
    return write(fd, pkt, len);
}

/* --------------- flow table --------------- */
typedef struct {
    uint32_t saddr, daddr;
    uint16_t sport, dport;
    int sock;
    int used;
    uint32_t seq_out;   /* next seq we send to client */
    uint32_t ack_out;   /* next ack we send to client */
    uint32_t seq_in;    /* last seq received from client */
    pthread_mutex_t lock;
} flow_t;

static flow_t flows[MAX_FLOWS];
static int tun_fd;
static uint32_t proxy_ip;
static uint16_t proxy_port;

static flow_t *flow_find(uint32_t s, uint16_t sp, uint32_t d, uint16_t dp) {
    for (int i = 0; i < MAX_FLOWS; i++)
        if (flows[i].used && flows[i].saddr == s && flows[i].sport == sp &&
            flows[i].daddr == d && flows[i].dport == dp)
            return &flows[i];
    return NULL;
}

static flow_t *flow_new(uint32_t s, uint16_t sp, uint32_t d, uint16_t dp) {
    for (int i = 0; i < MAX_FLOWS; i++) {
        if (!flows[i].used) {
            flows[i].used = 1;
            flows[i].saddr = s; flows[i].sport = sp;
            flows[i].daddr = d; flows[i].dport = dp;
            flows[i].sock = -1;
            pthread_mutex_init(&flows[i].lock, NULL);
            return &flows[i];
        }
    }
    return NULL;
}

/* --------------- packet builders --------------- */
static int send_tcp(uint32_t saddr, uint32_t daddr, uint16_t sport, uint16_t dport,
                    uint32_t seq, uint32_t ack, uint8_t flags, const uint8_t *data, int dlen) {
    uint8_t pkt[MTU];
    memset(pkt, 0, sizeof(pkt));
    int ihl = 20, tcp_len = 20 + dlen;
    pkt[0] = 0x45;
    *(uint16_t *)(pkt + 2) = htons(ihl + tcp_len);
    *(uint16_t *)(pkt + 4) = htons(0);
    *(uint16_t *)(pkt + 6) = htons(0x4000);
    pkt[8] = 64;
    pkt[9] = IPPROTO_TCP;
    *(uint32_t *)(pkt + 12) = saddr;
    *(uint32_t *)(pkt + 16) = daddr;
    *(uint16_t *)(pkt + 10) = csum((uint16_t *)pkt, ihl / 2);

    uint8_t *t = pkt + ihl;
    *(uint16_t *)(t + 0) = htons(sport);
    *(uint16_t *)(t + 2) = htons(dport);
    *(uint32_t *)(t + 4) = htonl(seq);
    *(uint32_t *)(t + 8) = htonl(ack);
    t[12] = (5 << 4);
    t[13] = flags;
    *(uint16_t *)(t + 14) = htons(65535);
    *(uint16_t *)(t + 16) = 0;
    *(uint16_t *)(t + 18) = 0;
    if (dlen && data) memcpy(t + 20, data, dlen);
    *(uint16_t *)(t + 16) = tcp_csum(saddr, daddr, t, tcp_len);

    return tun_write(tun_fd, pkt, ihl + tcp_len);
}

/* --------------- SOCKS5 --------------- */
static int socks_connect(uint32_t daddr, uint16_t dport) {
    int s = socket(AF_INET, SOCK_STREAM, 0);
    if (s < 0) return -1;
    struct timeval tv = {10, 0};
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    struct sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = proxy_ip;
    a.sin_port = htons(proxy_port);
    if (connect(s, (struct sockaddr *)&a, sizeof(a)) < 0) { close(s); return -1; }

    uint8_t gr[3] = {5, 1, 0};
    if (write(s, gr, 3) != 3) { close(s); return -1; }
    uint8_t rsp[2];
    if (read(s, rsp, 2) != 2 || rsp[0] != 5) { close(s); return -1; }

    uint8_t req[10] = {5, 1, 0, 1};
    memcpy(req + 4, &daddr, 4);
    req[8] = (uint8_t)(dport >> 8);
    req[9] = (uint8_t)(dport & 0xff);
    if (write(s, req, 10) != 10) { close(s); return -1; }

    uint8_t rep[10];
    if (read(s, rep, 10) != 10 || rep[1] != 0) { close(s); return -1; }
    tv.tv_sec = 0;
    tv.tv_usec = 0;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
    return s;
}

/* --------------- relay thread --------------- */
typedef struct { flow_t *f; } relay_arg_t;

static void *relay_thread(void *arg) {
    flow_t *f = ((relay_arg_t *)arg)->f;
    uint8_t buf[MTU];
    int s = f->sock;

    while (1) {
        int n = recv(s, buf, sizeof(buf), 0);
        if (n <= 0) break;
        pthread_mutex_lock(&f->lock);
        send_tcp(f->daddr, f->saddr, f->dport, f->sport, f->seq_out, f->ack_out,
                 (n ? 0x18 : 0x10) | (n ? 0 : 0), buf, n);
        f->seq_out += n;
        f->ack_out += n;
        pthread_mutex_unlock(&f->lock);
    }
    f->used = 0;
    close(s);
    free(arg);
    return NULL;
}

/* --------------- main loop --------------- */
int main(int argc, char **argv) {
    if (argc < 4) {
        fprintf(stderr, "usage: %s <tun> <proxy-ip> <proxy-port>\n", argv[0]);
        return 1;
    }
    const char *tunname = argv[1];
    inet_aton(argv[2], (struct in_addr *)&proxy_ip);
    proxy_port = atoi(argv[3]);

    tun_fd = tun_open(tunname);
    if (tun_fd < 0) return 1;
    fprintf(stderr, "tun2socks up on %s -> %s:%d\n", tunname, argv[2], proxy_port);

    uint8_t pkt[MTU];
    while (1) {
        int n = read(tun_fd, pkt, sizeof(pkt));
        if (n <= 0) continue;
        if (n < 40 || (pkt[0] >> 4) != 4 || pkt[9] != IPPROTO_TCP) continue;

        int ihl = (pkt[0] & 0xf) * 4;
        uint8_t *t = pkt + ihl;
        uint32_t saddr = *(uint32_t *)(pkt + 12);
        uint32_t daddr = *(uint32_t *)(pkt + 16);
        uint16_t sport = ntohs(*(uint16_t *)(t + 0));
        uint16_t dport = ntohs(*(uint16_t *)(t + 2));
        uint32_t seq = ntohl(*(uint32_t *)(t + 4));
        uint8_t flags = t[13];
        int dlen = n - ihl - (t[12] >> 4) * 4;

        flow_t *f = flow_find(saddr, sport, daddr, dport);
        if (!f) {
            if (!(flags & 0x02)) continue;   /* need SYN */
            f = flow_new(saddr, sport, daddr, dport);
            if (!f) continue;
            int s = socks_connect(daddr, dport);
            if (s < 0) { f->used = 0; continue; }
            f->sock = s;
            f->seq_out = 1;   /* arbitrary starting point */
            f->ack_out = seq + 1;
            f->seq_in = seq;
            /* SYN-ACK */
            send_tcp(daddr, saddr, dport, sport, f->seq_out, f->ack_out, 0x12, NULL, 0);
            f->seq_out++;
            relay_arg_t *a = malloc(sizeof(relay_arg_t));
            a->f = f;
            pthread_t th;
            pthread_create(&th, NULL, relay_thread, a);
            pthread_detach(th);
            continue;
        }

        if (dlen > 0) {
            /* strip and push payload */
            pthread_mutex_lock(&f->lock);
            send(f->sock, t + (t[12] >> 4) * 4, dlen, MSG_NOSIGNAL);
            f->ack_out = seq + dlen;
            f->seq_in = seq + dlen;
            /* ACK back */
            send_tcp(daddr, saddr, dport, sport, f->seq_out, f->ack_out, 0x10, NULL, 0);
            pthread_mutex_unlock(&f->lock);
        }
        if (flags & 0x01) { /* FIN */
            f->used = 0;
            close(f->sock);
        }
    }
    return 0;
}
