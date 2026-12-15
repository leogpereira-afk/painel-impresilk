// Porta de entrada do painel. Segue o desenho do app de RH (tela dividida:
// marca a esquerda, formulario a direita) para os dois sistemas da Impresilk
// parecerem a mesma casa.

import { useEffect, useRef, useState } from "react";
import { LogIn, User, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { login, loginComGoogle, motivoSaida } from "../lib/sessao.js";
import { CLIENT_ID_GOOGLE_PADRAO, clientIdDoGoogle, scriptDoGoogle, tentarEntradaSilenciosa, cancelarEntradaSilenciosa, marcouSemAuto } from "../lib/googleLogin.js";
import { ESPERA_SILENCIO_MS, deveTentarSilencio, aposFalhaDeRedeOuServidor } from "../lib/entradaGoogleAuto.mjs";
import BotaoGoogle from "../components/BotaoGoogle.jsx";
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
  const revisao = import.meta.env.MODE === "review";
  const [clientId, setClientId] = useState(() => (revisao ? "" : CLIENT_ID_GOOGLE_PADRAO));
  const [fase, setFase] = useState(() => (
    deveTentarSilencio({ review: revisao, semAuto: marcouSemAuto() }) ? "silencio" : "formulario"
  ));
  const [senhaAberta, setSenhaAberta] = useState(revisao || !CLIENT_ID_GOOGLE_PADRAO);

  const configGoogle = useRef(null);
  const tentativa = useRef(null);
  const aoConfirmar = useRef(aoEntrar);
  aoConfirmar.current = aoEntrar;

  function usarSenha() {
    tentativa.current?.abort();
    cancelarEntradaSilenciosa();
    setSenhaAberta(true);
    setFase("formulario");
  }

  useEffect(() => {
    if (revisao) return undefined;
    const controle = new AbortController();
    const { signal } = controle;
    tentativa.current = controle;
    const inicio = Date.now();
    // Uma consulta por montagem, mesmo quando a tentativa silenciosa vira formulário.
    configGoogle.current ??= clientIdDoGoogle();
    const script = fase === "silencio" ? scriptDoGoogle().catch(() => null) : null;
    (async () => {
      const id = await configGoogle.current;
      if (signal.aborted) return;
      setClientId(id);
      if (!id) {
        setSenhaAberta(true);
        setFase("formulario");
        return;
      }
      if (!script) return;
      const gis = await script;
      if (signal.aborted) return;
      if (!gis) {
        setSenhaAberta(true);
        setFase("formulario");
        return;
      }
      const esperarMs = Math.max(0, ESPERA_SILENCIO_MS - (Date.now() - inicio));
      const r = await tentarEntradaSilenciosa(id, { gis, esperarMs });
      if (signal.aborted) return;
      if (r.credential) {
        // A validação da credencial já obtida tem um prazo próprio.
        const limite = setTimeout(() => {
          controle.abort();
          setErro("A confirmação do Google demorou. Tente novamente ou use sua senha.");
          setSenhaAberta(true);
          setFase("formulario");
        }, 15000);
        signal.addEventListener("abort", () => clearTimeout(limite), { once: true });
        try {
          const s = await loginComGoogle(r.credential, signal);
          if (!signal.aborted) aoConfirmar.current?.(s);
        } catch (err) {
          if (signal.aborted) return;
          setErro(err.message || "Não consegui entrar com o Google.");
          if (aposFalhaDeRedeOuServidor(err.motivo).expandirSenha) setSenhaAberta(true);
          setFase("formulario");
        } finally {
          clearTimeout(limite);
        }
        return;
      }
      if (r.expandirSenha) setSenhaAberta(true);
      if (r.aviso) setErro(r.aviso);
      setFase("formulario");
    })();
    return () => {
      controle.abort();
      cancelarEntradaSilenciosa();
    };
  }, [revisao, fase]);

  function googleFalhou() {
    setSenhaAberta(true);
    setErro("Não consegui carregar o botão do Google. Entre com usuário e senha.");
  }

  async function comGoogle(idToken) {
    if (import.meta.env.MODE === "review") { aoEntrar?.({ demonstracao: true }); return; }
    if (enviando) return;
    setErro("");
    setEnviando(true);
    try {
      const s = await loginComGoogle(idToken);
      aoEntrar?.(s);
    } catch (err) {
      setErro(err.message || "Não consegui entrar com o Google.");
      if (aposFalhaDeRedeOuServidor(err.motivo).expandirSenha) setSenhaAberta(true);
    } finally {
      setEnviando(false);
    }
  }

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

  if (fase === "silencio") {
    return (
      <div key="verificando" className="login-revisado grid min-h-screen place-items-center bg-canvas px-5">
        <div className="card w-full max-w-sm p-8 text-center">
          <img loading="lazy" src={logoColor} alt="Impresilk" className="mx-auto h-9 w-auto dark:hidden" />
          <img loading="lazy" src={logoWhite} alt="" className="mx-auto hidden h-9 w-auto dark:block" />
          <p className="mt-6 text-sm text-slate-600" role="status">Entrando com Google…</p>
          <button className="login-senha-link" type="button" onClick={usarSenha}>
            Entrar com usuário e senha
          </button>
        </div>
      </div>
    );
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
        <img loading="lazy" src={logoWhite} alt="Impresilk" className="h-9 w-auto max-w-[190px] object-contain" />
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
          <Silk loading="lazy"/>
        </div>
        <p className="text-sm text-white/50">Impresilk Soluções Visuais · Montes Claros/MG</p>
      </div>

      {/* Lado do formulario */}
      <div className="flex items-center justify-center bg-canvas px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="card p-7 sm:p-8">
            <img loading="lazy" src={logoColor} alt="Impresilk" className="mx-auto h-9 w-auto dark:hidden" />
            <img loading="lazy" src={logoWhite} alt="Impresilk" className="mx-auto hidden h-9 w-auto dark:block" />

            <div className="silk-login-mobile"><Silk portrait decorative loading="lazy"/><h2 className="font-display text-xl font-semibold text-slate-900">
              Acessar o painel
            </h2></div>
            <p className="mt-1 text-sm text-slate-500">
              {clientId && !senhaAberta ? "Bem-vindo. Entre com Google." : "Bem-vindo. Entre com seu usuário e sua senha."}
            </p>
            {import.meta.env.MODE === "review" && <div className="login-demo"><strong>Prévia local</strong><p>Conheça o percurso sem usar suas credenciais.</p><button className="btn-outline" type="button" onClick={()=>aoEntrar?.({demonstracao:true})}>Explorar demonstração</button></div>}

            {!erro && motivo && (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-warn-50 px-3 py-2 text-sm text-warn-700">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                {motivo}
              </p>
            )}
            {erro && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                {erro}
              </p>
            )}

            {clientId && (
              <div className="login-google">
                <p className="text-sm font-semibold text-slate-900">Entrar com Google</p>
                <BotaoGoogle clientId={clientId} rotulo="Entrar com Google" texto="signin_with" onCredential={comGoogle} onFalha={googleFalhou} disabled={enviando} />
              </div>
            )}

            {clientId && (
              <button
                type="button"
                id="abrir-senha"
                className="login-senha-link"
                aria-expanded={senhaAberta}
                aria-controls="login-senha"
                onClick={() => setSenhaAberta((v) => !v)}
              >
                Não tem Google? Entrar com usuário e senha
              </button>
            )}

            {(senhaAberta || !clientId) && (
            <form id="login-senha" onSubmit={enviar} className={clientId ? "space-y-4" : "mt-6 space-y-4"}>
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
            )}
          </div>

          <p className="mt-4 px-1 text-center text-xs text-slate-400">
            Esqueceu a senha? Fale com a direção para redefinir.
          </p>
        </div>
      </div>
    </div>
  );
}
