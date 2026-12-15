import { useRef, useState } from 'react';
import { FolderOpen, Network, LockKeyhole, UsersRound, FileDown } from 'lucide-react';
import { lerArquivo } from './arquivo.mjs';
import './arquivo.css';

export default function AbrirQuadro({ abrir }) {
  const input = useRef(null);
  const [erro, avisar] = useState('');
  const [lendo, aguardar] = useState(false);
  async function carregar(evento) {
    const arquivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!arquivo) return;
    if (arquivo.size > 25 * 1024 * 1024) {
      avisar('Escolha um arquivo de até 25 MB.');
      return;
    }
    aguardar(true);
    try {
      abrir(lerArquivo(JSON.parse(await arquivo.text())));
    } catch {
      avisar('Confira se é um arquivo JSON exportado pelo Organograma Vivo. Nenhum dado foi alterado.');
    } finally {
      aguardar(false);
    }
  }
  return (
    <div className="ov">
      <div className="ov-head">
        <div>
          <div className="ov-label">Impresilk · Painel de gestão</div>
          <h1>Organograma Vivo</h1>
        </div>
      </div>
      <section className="ov-abertura">
        <div className="ov-abrir-principal">
          <span className="ov-abrir-icone">
            <Network />
          </span>
          <h2>Abrir o quadro da equipe</h2>
          <p>
            Escolha o arquivo privado da Impresilk para ver os setores, as pessoas e as posições a preencher.
          </p>
          <input
            type="file"
            hidden
            ref={input}
            aria-label="Arquivo do organograma"
            accept=".json,application/json"
            onChange={carregar}
          />
          <button
            type="button"
            className="ov-btn ov-primary"
            onClick={() => input.current.click()}
            disabled={lendo}
          >
            <FolderOpen />
            {lendo ? 'Lendo arquivo…' : 'Abrir arquivo privado'}
          </button>
          <small>Organograma-Setores.json ou a última cópia que você salvou</small>
          {erro && <p role="alert">{erro}</p>}
          <button className="ov-btn" type="button" onClick={() => abrir(lerArquivo())} disabled={lendo}>
            Começar com setores vazios
          </button>
        </div>
        <div className="ov-abrir-guia">
          <h2>Como organizar o quadro</h2>
          <div>
            <UsersRound />
            <p>
              <b>Gerentes e líderes</b>Abra o cartão de um setor e escolha a função de cada pessoa. O setor
              pode ter mais de um responsável ou ficar sem liderança.
            </p>
          </div>
          <div>
            <LockKeyhole />
            <p>
              <b>Arquivo privado</b>Os dados ficam nesta aba. A leitura dos indicadores corresponde à data
              salva no arquivo.
            </p>
          </div>
          <div>
            <FileDown />
            <p>
              <b>Guarde suas alterações</b>Use Salvar arquivo antes de sair. Abra a cópia mais recente para
              continuar. Para imprimir, use Salvar em PDF.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
