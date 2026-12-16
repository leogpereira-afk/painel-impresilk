const tabela = 'painel_industrias_versoes';
const campos = 'versao,salvoEm:salvo_em,autor,motivo';

export function versoes(sb) {
  return {
    async ler() {
      const { data, error } = await sb
        .from(tabela)
        .select('versao,documento')
        .order('versao', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    async historico(versao) {
      if (versao === 0) return [];
      const { data, error } = await sb
        .from(tabela)
        .select(campos)
        .lte('versao', versao)
        .order('versao', { ascending: false })
        .limit(50);
      if (error || data?.[0]?.versao !== versao) throw Error('Histórico incompleto');
      return data;
    },
    async gravar(versao, documento, autor, motivo) {
      const { data, error } = await sb
        .from(tabela)
        .insert({ versao: versao + 1, documento, autor, motivo })
        .select(campos)
        .single();
      if (error?.code === '23505') return null;
      if (error || data?.versao !== versao + 1) throw Error('Gravação sem confirmação');
      return data;
    },
  };
}
