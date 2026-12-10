"""Costruisce `riservati-banco.pcap`: la cattura di prova dei valori riservati (S7). Solo libreria standard.

Uso: `python3 tests/dati/genera_riservati_pcap.py` (riscrive il file accanto a questo script).
Solo valori INVENTATI e indirizzi di documentazione (RFC 5737): `Prova-Segreto-7731`, `comunita-di-prova-7731`.
Un accesso per protocollo (FTP, POP3, IMAP, SMTP AUTH PLAIN e AUTH LOGIN, HTTP Basic, LDAP, SNMP v2c) e un secondo
accesso FTP identico, per provare che lo stesso valore fra gli stessi due host fa una riga sola con `volte` = 2.
Checksum a zero: l'ascolto non li guarda.
"""
import base64
import os
import struct

UTENTE = b"prova-utente"
SEGRETO = b"Prova-Segreto-7731"
COMUNITA = b"comunita-di-prova-7731"
INIZIO = 1796810400  # 2026-12-09 10:00:00 UTC

CLIENT = "192.0.2.10"
SERVER = "198.51.100."


def _ip(a: str) -> bytes:
    return bytes(int(x) for x in a.split("."))


def _eth(proto_ip: bytes) -> bytes:
    return b"\x02\x00\x00\x00\x00\x02" + b"\x02\x00\x00\x00\x00\x01" + b"\x08\x00" + proto_ip


def _ipv4(proto: int, src: str, dst: str, livello4: bytes) -> bytes:
    totale = 20 + len(livello4)
    testa = struct.pack("!BBHHHBBH4s4s", 0x45, 0, totale, 1, 0x4000, 64, proto, 0, _ip(src), _ip(dst))
    return _eth(testa + livello4)


def tcp(src: str, sport: int, dst: str, dport: int, dati: bytes, seq: int) -> bytes:
    testa = struct.pack("!HHIIBBHHH", sport, dport, seq, 1, 5 << 4, 0x18, 65535, 0, 0)
    return _ipv4(6, src, dst, testa + dati)


def udp(src: str, sport: int, dst: str, dport: int, dati: bytes) -> bytes:
    return _ipv4(17, src, dst, struct.pack("!HHHH", sport, dport, 8 + len(dati), 0) + dati)


def _ber(tag: int, valore: bytes) -> bytes:
    n = len(valore)
    lungo = bytes([n]) if n < 128 else bytes([0x81, n]) if n < 256 else bytes([0x82, n >> 8, n & 255])
    return bytes([tag]) + lungo + valore


def ldap_bind(nome: bytes, password: bytes) -> bytes:
    bind = _ber(0x60, _ber(0x02, b"\x03") + _ber(0x04, nome) + _ber(0x80, password))
    return _ber(0x30, _ber(0x02, b"\x01") + bind)


def snmp_v2c(comunita: bytes) -> bytes:
    pdu = _ber(0xA0, _ber(0x02, b"\x01") + _ber(0x02, b"\x00") + _ber(0x02, b"\x00")
               + _ber(0x30, _ber(0x30, _ber(0x06, b"\x2b\x06\x01\x02\x01\x01\x01\x00") + _ber(0x05, b""))))
    return _ber(0x30, _ber(0x02, b"\x01") + _ber(0x04, comunita) + pdu)


def b64(b: bytes) -> bytes:
    return base64.b64encode(b)


def pacchetti() -> list[bytes]:
    p = []
    ftp = lambda sport, host: [  # noqa: E731
        tcp(CLIENT, sport, SERVER + host, 21, b"USER " + UTENTE + b"\r\n", 1),
        tcp(CLIENT, sport, SERVER + host, 21, b"PASS " + SEGRETO + b"\r\n", 100)]
    p += ftp(40001, "21")
    p += [tcp(CLIENT, 40002, SERVER + "110", 110, b"USER " + UTENTE + b"\r\n", 1),
          tcp(CLIENT, 40002, SERVER + "110", 110, b"PASS " + SEGRETO + b"\r\n", 100)]
    p += [tcp(CLIENT, 40003, SERVER + "143", 143, b"a1 LOGIN " + UTENTE + b' "' + SEGRETO + b'"\r\n', 1)]
    p += [tcp(CLIENT, 40004, SERVER + "25", 25, b"AUTH PLAIN " + b64(b"\0" + UTENTE + b"\0" + SEGRETO) + b"\r\n", 1)]
    p += [tcp(CLIENT, 40005, SERVER + "26", 25, b"AUTH LOGIN\r\n", 1),
          tcp(CLIENT, 40005, SERVER + "26", 25, b64(UTENTE) + b"\r\n", 20),
          tcp(CLIENT, 40005, SERVER + "26", 25, b64(SEGRETO) + b"\r\n", 40)]
    p += [tcp(CLIENT, 40006, SERVER + "80", 80, b"GET /area HTTP/1.1\r\nHost: esempio.test\r\nAuthorization: Basic "
              + b64(UTENTE + b":" + SEGRETO) + b"\r\nUser-Agent: banco\r\n\r\n", 1)]
    p += [tcp(CLIENT, 40007, SERVER + "89", 389, ldap_bind(b"cn=" + UTENTE + b",dc=esempio,dc=test", SEGRETO), 1)]
    p += [udp(CLIENT, 40008, SERVER + "61", 161, snmp_v2c(COMUNITA))]
    p += ftp(40009, "21")  # lo stesso valore, gli stessi due host: una riga, volte = 2
    return p


def scrivi(percorso: str) -> None:
    with open(percorso, "wb") as f:
        f.write(struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 65535, 1))
        for i, dati in enumerate(pacchetti()):
            f.write(struct.pack("<IIII", INIZIO + i, 0, len(dati), len(dati)) + dati)


if __name__ == "__main__":
    scrivi(os.path.join(os.path.dirname(os.path.abspath(__file__)), "riservati-banco.pcap"))
