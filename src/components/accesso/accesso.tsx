/**
 * La pagina di accesso unica, per le app React e Next con utenti propri (29/12/2026; Riccardo: «puoi uniformare la UI di
 * accesso»). Uguale a quella di Entra: logo su navy, nome dell'applicazione, «Accedi con Microsoft», e sotto nome e password.
 * Copia di DA-Template/pagina-accesso/accesso.tsx: si modifica là. Il foglio lo genera isola_css.py.
 */
import type { InputHTMLAttributes, ReactNode } from "react";
import "./accesso.css";

export function PaginaAccesso({ nome, nota, logo, children }: { nome: ReactNode; nota: string; logo: string; children: ReactNode }) {
  return (
    <div className="accesso">
      <div className="guscio">
        <div className="atmosfera" aria-hidden="true" />
        <main className="pannello">
          <div className="testata">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logo" src={logo} alt="Domarc" width={240} height={90} />
          </div>
          <div className="corpo">
            <p className="richiedente">
              <span className="richiedente-etichetta">Stai entrando in</span>
              <span className="richiedente-nome">{nome}</span>
              <span className="richiedente-nota">{nota}</span>
            </p>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

/** «Accedi con Microsoft»: stesse parole e stesso posto in tutte le app. Si mostra solo dove Entra è configurata. */
export function ConMicrosoft({ onClick, inCorso }: { onClick: () => void; inCorso: boolean }) {
  return (
    <>
      <button type="button" className="bottone-microsoft" disabled={inCorso} onClick={onClick}>
        <svg viewBox="0 0 21 21" width="18" height="18" aria-hidden="true" focusable="false">
          <rect x="1" y="1" width="9" height="9" fill="rgb(242,80,34)" /><rect x="11" y="1" width="9" height="9" fill="rgb(127,186,0)" />
          <rect x="1" y="11" width="9" height="9" fill="rgb(0,164,239)" /><rect x="11" y="11" width="9" height="9" fill="rgb(255,185,0)" />
        </svg>
        <span>{inCorso ? "Accesso in corso…" : "Accedi con Microsoft"}</span>
      </button>
      <p className="nota-microsoft">Account aziendale, con la verifica in due passaggi.</p>
      <p className="oppure">oppure</p>
    </>
  );
}

export function Campo({ etichetta, className = "", ...resto }: { etichetta: string } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className={`campo ${className}`}><span>{etichetta}</span><input {...resto} /></label>;
}
