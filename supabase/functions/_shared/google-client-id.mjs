// ID público do cliente OAuth Web "Painel Impresilk — login",
// no projeto GCP painel-impresilk. Não é segredo: o navegador precisa dele
// para o botão do Google, e o servidor confere o aud do ID token contra ele.
//
// Origens autorizadas: https://leogpereira-afk.github.io,
// http://localhost:5173 e http://127.0.0.1:5173.
//
// O segredo GOOGLE_LOGIN_CLIENT_ID, quando é um client id válido, substitui
// este valor. Vazio ou inválido deixa este padrão valendo.

export const CLIENT_ID_GOOGLE_PADRAO =
  "692175882563-v6v2u8nv8ecvh1itbi9imugtdp5334ok.apps.googleusercontent.com";
