// Porta de entrada do painel. Segue o desenho do app de RH (tela dividida:
// marca a esquerda, formulario a direita) para os dois sistemas da Impresilk
// parecerem a mesma casa.

import { useEffect, useRef, useState } from "react";
import { LogIn, User, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { login, loginGoogle, motivoSaida } from "../lib/sessao.js";
import { configuracaoGoogle } from "../lib/entradaUnica.js";
import logoColor from "../assets/brand/logo-color.png";
import logoWhite from "../assets/brand/logo-white.png";
import Silk from "../components/Silk.jsx";
import "../components/login-revisado.css";

export default function Login({ aoEntrar }) {
  // Lembra so o USUARIO, nunca a senha: guardar senha no navegador seria
  // entregar o acesso a quem sentar na maquina.
  const K_LEMBRAR = "painel_ultimo_usuario";
  const [usuario, setUsuario] = useState(() => {
    try {
      return localStorage.getItem(K_LEMBRAR) || "";
    } catch {
      return "";
    }
  });
  const [lembrar, setLembrar] = useState(() => {
    try {
      return !!localStorage.getItem(K_LEMBRAR);
    } catch {
      return false;
    }
  });
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [erro, setErro] = useState("");
  // Lido UMA vez na montagem: motivoSaida() ja apaga a mensagem ao ler, entao
  // ela nao pode ficar dentro do render.
  const [motivo] = useState(motivoSaida);
  const [enviando, setEnviando] = useState(false);
  const [clientIdGoogle, setClientIdGoogle] = useState("");
  const [googlePronto, setGooglePronto] = useState(false);

  useEffect(() => {
    if (import.meta.env.MODE === "review") return undefined;
    let vivo = true;
    configuracaoGoogle().then((id) => { if (vivo && id) setClientIdGoogle(id); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  async function enviar(e) {
    e.preventDefault();
    if (import.meta.env.MODE === "review") { aoEntrar?.({demonstracao:true}); return; }
    if (enviando) return;
    setErro("");
    setEnviando(true);
    try {
      const s = await login(usuario, senha);
      try {
        if (lembrar) localStorage.setItem(K_LEMBRAR, usuario.trim());
        else localStorage.removeItem(K_LEMBRAR);
      } catch {}
      aoEntrar?.(s);
    } catch (err) {
      setErro(err.message || "Nao consegui entrar.");
      setSenha("");
    } finally {
      setEnviando(false);
    }
  }

  async function entrarComGoogle(credential) {
    if (enviando) return;
    setErro("");
    setEnviando(true);
    try {
      const s = await loginGoogle(credential);
      aoEntrar?.(s);
    } catch (err) {
      setErro(err.message || "Não consegui entrar com o Google.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="login-revisado grid min-h-screen lg:grid-cols-2">
      {/* Lado da marca: so no desktop, para o celular ir direto ao formulario. */}
      <div
        className="relative hidden flex-col justify-between p-10 text-white lg:flex"
        style={{ background: "linear-gradient(150deg, #16334f 0%, #0f2236 55%, #0c1c2e 100%)" }}
      >
        {/* max-w impede a logo de esticar na coluna larga: `w-auto` sozinho
            deixa a imagem assumir a largura do flex e ela borra. */}
        <img src={logoWhite} alt="Impresilk" className="h-9 w-auto max-w-[190px] object-contain" />
        <div className="silk-login-scene">
          <div>
          <h1 className="max-w-md font-display text-4xl font-bold leading-tight tracking-tight">
            Sua equipe conectada.
            Sua gestão organizada.
          </h1>
          <p className="mt-4 max-w-md leading-relaxed text-white/70">
            Entre no Painel para acompanhar a operação e encontrar os sistemas da Impresilk. Cada pessoa acessa as áreas liberadas para seu trabalho.
          </p>
          <p className="silk-login-name">Silk, o mascote da Impresilk.</p>
          </div>
          <Silk/>
        </div>
        <p className="text-sm text-white/50">Impresilk Soluções Visuais · Montes Claros/MG</p>
      </div>

      {/* Lado do formulario */}
      <div className="flex items-center justify-center bg-canvas px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="card p-7 sm:p-8">
            <img src={logoColor} alt="Impresilk" className="mx-auto h-9 w-auto dark:hidden" />
            <img src={logoWhite} alt="Impresilk" className="mx-auto hidden h-9 w-auto dark:block" />

            <div className="silk-login-mobile"><Silk portrait decorative/><h2 className="font-display text-xl font-semibold text-slate-900">
              Acessar o painel
            </h2></div>
            <p className="mt-1 text-sm text-slate-500">
              {clientIdGoogle
                ? "Bem-vindo. Entre com o Google ou com seu usuário e sua senha."
                : "Bem-vindo. Entre com seu usuário e sua senha."}
            </p>
            {import.meta.env.MODE === "review" && <div className="login-demo"><strong>Prévia local</strong><p>Conheça o percurso sem usar suas credenciais.</p><button className="btn-outline" type="button" onClick={()=>aoEntrar?.({demonstracao:true})}>Explorar demonstração</button></div>}

            {clientIdGoogle && (
              <>
                <BotaoGoogle
                  clientId={clientIdGoogle}
                  ocupado={enviando}
                  pronto={googlePronto}
                  aoPronto={() => setGooglePronto(true)}
                  aoEntrar={entrarComGoogle}
                  aoErro={setErro}
                />
                <p className="login-divisor">ou</p>
              </>
            )}

            <form onSubmit={enviar} className={clientIdGoogle ? "space-y-4" : "mt-6 space-y-4"}>
              <div>
                <label className="label" htmlFor="usuario">
                  Usuário
                </label>
                <div className="relative">
                  <User
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="usuario"
                    className="input pl-9"
                    value={usuario}
                    onChange={(e) => setUsuario(e.target.value)}
                    placeholder="Seu usuário"
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </div>
              </div>

              <div>
                <label className="label" htmlFor="senha">
                  Senha
                </label>
                <div className="relative">
                  <input
                    id="senha"
                    type={verSenha ? "text" : "password"}
                    className="input pr-10"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Sua senha"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setVerSenha((v) => !v)}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    aria-label={verSenha ? "Ocultar senha" : "Mostrar senha"}
                  >
                    {verSenha ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Por que a pessoa voltou para o login. Vem de sair(motivo) e
                  so aparece uma vez -- ate 04/08/2026 o cracha vencia no meio
                  do trabalho e a tela virava esta aqui, calada. */}
              {!erro && motivo && (
                <p className="flex items-start gap-2 rounded-lg bg-warn-50 px-3 py-2 text-sm text-warn-700">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  {motivo}
                </p>
              )}

              {erro && (
                <p role="alert" className="flex items-start gap-2 rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  {erro}
                </p>
              )}

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={lembrar}
                  onChange={(e) => setLembrar(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand-200"
                />
                Lembrar meu usuário neste aparelho
              </label>

              <button type="submit" className="btn-primary w-full" disabled={enviando}>
                <LogIn size={16} strokeWidth={2.4} />
                {enviando ? "Entrando..." : "Entrar"}
              </button>
            </form>
          </div>

          <p className="mt-4 px-1 text-center text-xs text-slate-400">
            Esqueceu a senha? Fale com a direção para redefinir.
          </p>
        </div>
      </div>
    </div>
  );
}

const SCRIPT_GOOGLE = "https://accounts.google.com/gsi/client?hl=pt-BR";
let scriptGoogle = null;
function carregarScriptGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptGoogle) return scriptGoogle;
  scriptGoogle = new Promise((ok, erro) => {
    const sc = document.createElement("script");
    sc.src = SCRIPT_GOOGLE;
    sc.async = true;
    const limite = setTimeout(() => { sc.remove(); erro(new Error("demorou")); }, 15000);
    sc.onload = () => { clearTimeout(limite); ok(); };
    sc.onerror = () => { clearTimeout(limite); sc.remove(); erro(new Error("rede")); };
    document.head.appendChild(sc);
  }).catch((e) => { scriptGoogle = null; throw e; });
  return scriptGoogle;
}

/* O texto visível é o nosso ("Entrar com Google"). O clique, quando o script
   carregou, cai no botão oficial do Google por cima — é ele que entrega o
   ID token. Antes disso, o nosso botão avisa que ainda está carregando. */
function BotaoGoogle({ clientId, ocupado, pronto, aoPronto, aoEntrar, aoErro }) {
  const caixa = useRef(null);
  const aoEntrarRef = useRef(aoEntrar);
  const aoErroRef = useRef(aoErro);
  const aoProntoRef = useRef(aoPronto);
  aoEntrarRef.current = aoEntrar;
  aoErroRef.current = aoErro;
  aoProntoRef.current = aoPronto;

  useEffect(() => {
    const el = caixa.current;
    if (!clientId || !el) return undefined;
    let vivo = true;
    carregarScriptGoogle().then(() => {
      if (!vivo || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (resp) => {
          if (resp?.credential) aoEntrarRef.current(resp.credential);
          else aoErroRef.current("Não consegui confirmar o login do Google. Tente de novo.");
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        context: "signin",
        ux_mode: "popup",
      });
      el.replaceChildren();
      const largura = Math.max(280, Math.min(400, el.parentElement?.clientWidth || 320));
      window.google.accounts.id.renderButton(el, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "signin_with",
        shape: "rectangular",
        logo_alignment: "left",
        width: largura,
        locale: "pt-BR",
      });
      aoProntoRef.current();
    }).catch(() => {
      if (vivo) aoErroRef.current("Não consegui carregar o login do Google. Entre com usuário e senha.");
    });
    return () => { vivo = false; };
  }, [clientId]);

  return (
    <div className={`login-google${ocupado ? " login-google-ocupado" : ""}`} aria-busy={ocupado || undefined}>
      <button
        type="button"
        className="login-google-rotulo"
        disabled={ocupado}
        onClick={() => {
          if (!pronto) aoErro("O login do Google ainda está carregando. Tente de novo em instantes.");
        }}
      >
        Entrar com Google
      </button>
      <div ref={caixa} className={pronto ? "login-google-oficial" : "login-google-oficial login-google-oficial-off"} />
    </div>
  );
}
