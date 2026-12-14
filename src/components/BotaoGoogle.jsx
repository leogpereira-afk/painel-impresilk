// Botão oficial do Google Identity Services. O rótulo nosso ("Entrar com
// Google" / "Vincular conta Google") fica na tela; o botão do Google devolve
// o ID token, e só o servidor decide se ele vale.

import { useEffect, useRef, useState } from "react";
import { scriptDoGoogle } from "../lib/googleLogin.js";

export default function BotaoGoogle({ clientId, rotulo, texto = "signin_with", onCredential, onFalha, disabled }) {
  const caixa = useRef(null);
  const aoToken = useRef(onCredential);
  const aoFalha = useRef(onFalha);
  aoToken.current = onCredential;
  aoFalha.current = onFalha;
  const [falha, setFalha] = useState("");

  useEffect(() => {
    if (!clientId || disabled) return undefined;
    let cancelado = false;
    setFalha("");
    scriptDoGoogle().then((gis) => {
      if (cancelado || !caixa.current) return;
      gis.initialize({
        client_id: clientId,
        callback: (resp) => {
          if (resp?.credential) aoToken.current?.(resp.credential);
        },
        ux_mode: "popup",
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      caixa.current.replaceChildren();
      gis.renderButton(caixa.current, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: texto,
        shape: "rectangular",
        width: 280,
        locale: "pt-BR",
        logo_alignment: "left",
      });
    }).catch(() => {
      if (cancelado) return;
      if (aoFalha.current) aoFalha.current();
      else setFalha("Não consegui carregar o botão do Google. Use seu usuário e sua senha.");
    });
    return () => { cancelado = true; };
  }, [clientId, texto, disabled]);

  if (!clientId) return null;
  return (
    <div className="login-google-botao">
      <p className="sr-only">{rotulo}</p>
      <div ref={caixa} />
      {falha && <p className="text-sm text-slate-500">{falha}</p>}
    </div>
  );
}
