const tabela = 'painel_organograma_versoes';
const carimbo = 'versao,salvoEm:salvo_em';

export function versoes(sb) {
  return {
    async lerMapa() {
      const { data, error } = await sb
        .from(tabela)
        .select(carimbo + ',documento')
        .order('versao', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    async gravarMapa(anterior, documento, autor) {
      // O handler já conferiu a versão lida. Se alguém salvou depois dessa
      // leitura, a PK rejeita a segunda inserção sem sobrescrever a primeira.
      const { data, error } = await sb
        .from(tabela)
        .insert({ versao: anterior + 1, documento, autor })
        .select(carimbo)
        .single();
      if (error?.code === '23505') return null;
      if (error) throw error;
      if (!data) throw Error('Gravação sem confirmação.');
      return data;
    },
  };
}
