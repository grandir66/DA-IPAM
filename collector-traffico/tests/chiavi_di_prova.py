"""Chiavi di prova per i valori riservati (S7): generate qui, in una cartella temporanea, con `openssl genpkey`.
Nessuna chiave sta nel repo (è pubblico). Si generano una volta per processo e si tolgono all'uscita."""
import atexit
import base64
import json
import os
import shutil
import subprocess
import tempfile

_CACHE: dict[str, dict] = {}


def _openssl(*argomenti: str, dati: bytes | None = None) -> bytes:
    return subprocess.run(["openssl", *argomenti], input=dati, check=True, capture_output=True, timeout=60).stdout


def chiavi() -> dict[str, dict]:
    """`a` e `b`: RSA 3072; `rsa2048`; `ec` (P-256). Ognuna: {privata: percorso, privata_pem, pubblica_pem}."""
    if _CACHE:
        return _CACHE
    cartella = tempfile.mkdtemp(prefix="chiavi-prova-")
    atexit.register(shutil.rmtree, cartella, True)
    for nome, algoritmo in (("a", ["RSA", "rsa_keygen_bits:3072"]), ("b", ["RSA", "rsa_keygen_bits:3072"]),
                            ("rsa2048", ["RSA", "rsa_keygen_bits:2048"]), ("ec", ["EC", "ec_paramgen_curve:P-256"])):
        priv = os.path.join(cartella, f"{nome}.key")
        _openssl("genpkey", "-algorithm", algoritmo[0], "-pkeyopt", algoritmo[1], "-out", priv)
        pub = _openssl("pkey", "-in", priv, "-pubout").decode()
        with open(priv, encoding="ascii") as f:
            _CACHE[nome] = {"privata": priv, "privata_pem": f.read(), "pubblica_pem": pub}
    return _CACHE


def decifra(privata: str, cifrato: str) -> dict:
    """Il `{"u":…, "v":…}` dentro una riga, aperto con la chiave PRIVATA di prova."""
    chiaro = _openssl("pkeyutl", "-decrypt", "-inkey", privata, "-pkeyopt", "rsa_padding_mode:oaep",
                      "-pkeyopt", "rsa_oaep_md:sha256", "-pkeyopt", "rsa_mgf1_md:sha256", dati=base64.b64decode(cifrato))
    return json.loads(chiaro.decode("utf-8"))
