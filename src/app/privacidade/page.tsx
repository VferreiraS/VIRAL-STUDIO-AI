import Link from "next/link";
import { Logo } from "@/components/nav";

export const metadata = { title: "Política de Privacidade" };

export default function Privacy() {
  const S = ({ t, children }: { t: string; children: React.ReactNode }) => (<section className="mt-8"><h2 className="text-lg font-semibold">{t}</h2><div className="mt-2 space-y-2 text-[15px] leading-relaxed text-fg-dim">{children}</div></section>);
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Política de Privacidade</h1>
      <p className="mt-2 text-sm text-fg-mute">Resumo operacional alinhado à LGPD (Lei 13.709/2018). Quem opera esta instalação é o controlador dos dados e deve complementar este texto com seus dados de contato e o Encarregado (DPO).</p>
      <S t="Dados que tratamos">
        <p>Conta (nome, e-mail, senha armazenada apenas como hash bcrypt), vídeos enviados, miniaturas e quadros extraídos, transcrições e resultados das análises.</p>
      </S>
      <S t="Finalidade e base legal">
        <p>Executar o serviço que você solicita (análise, geração de textos e limpeza de metadados) — execução de contrato (art. 7º, V) — e seu consentimento no cadastro (art. 7º, I).</p>
      </S>
      <S t="Privacidade por padrão">
        <p>Todos os vídeos são privados e acessíveis somente pela sua conta. Os arquivos ficam no armazenamento do servidor, fora de qualquer pasta pública.</p>
      </S>
      <S t="Compartilhamento com terceiros">
        <p>Para a análise criativa, quadros do vídeo e o texto transcrito são enviados ao provedor de IA configurado pelo operador (por padrão, Anthropic). A transcrição pode ser feita <b>localmente no servidor</b> (faster-whisper — o áudio não sai da máquina) ou, se o operador preferir, por uma API de transcrição (OpenAI Whisper ou compatível), caso em que o áudio é enviado a esse provedor. O OCR do texto na tela e a leitura de metadados (ExifTool) são sempre locais. Os envios a terceiros só ocorrem quando o operador ativa essas integrações. O arquivo de vídeo completo nunca é enviado a terceiros.</p>
      </S>
      <S t="Retenção e exclusão">
        <p>Você escolhe em Configurações por quanto tempo guardamos os arquivos de vídeo (7, 30, 90 dias ou até excluir). Ao vencer, original e versão limpa são removidos automaticamente. Você pode excluir projetos, todos os vídeos ou a conta inteira a qualquer momento; os arquivos são sobrescritos e apagados na hora (em armazenamento SSD/cópia-na-escrita a sobrescrita é melhor esforço).</p>
      </S>
      <S t="Seus direitos">
        <p>Acesso, correção, portabilidade (exportação em JSON em Configurações), eliminação e revogação do consentimento. Para outros pedidos, contate o operador desta instalação.</p>
      </S>
      <S t="Remoção de metadados">
        <p>A ferramenta remove dados pessoais embutidos no arquivo (localização, dispositivo, datas, software). Ela <b>preserva</b> avisos de copyright/licença e não remove marcas d’água, créditos ou informações de procedência.</p>
      </S>
    </div>
  );
}
