# Viral Potential Score — metodologia

Estimativa de **qualidade de preparo** do conteúdo (0–100). **Não é previsão de viralização.**

| Critério | Peso | Origem |
|---|---|---|
| Força do gancho inicial | 20 | IA (70%) + medição (30%): silêncio inicial, 1ª fala, 1ª mudança de cena |
| Potencial de retenção | 15 | IA (60%) + medição (40%): duração vs. faixa ideal, ritmo, silêncio |
| Clareza da mensagem | 15 | IA (50%) + medição (50%): loudness EBU R128, silêncio, variação de volume, palavras/min |
| Ritmo | 12 | IA (40%) + medição (60%): duração média de plano, cortes/min, silêncio |
| Interesse do assunto | 12 | IA |
| Adequação à plataforma | 10 | 100% medido: proporção, resolução, duração, tamanho, fps vs. `platforms.json` |
| Compartilhamento | 8 | IA |
| Qualidade audiovisual | 8 | 100% medido: resolução, fps, loudness, true-peak, taxa de bits |

Sem IA configurada: critérios medidos continuam; gancho/retenção usam só medições (confiança baixa); interesse e compartilhamento ficam **neutros (50)** e a nota é rotulada "parcial (sem IA)".
Cada critério mostra fonte, confiança, medições usadas, pontos fortes/fracos e melhorias; "O que elevaria a nota" lista o ganho máximo possível por critério.
Implementação: `src/server/scoring.ts` (testes em `tests/unit.test.ts`).
