# Mundo das Sombras — versão visual

Versão web jogável da **Cripta do Sino**: tática por turnos em pixel art isométrica, feita com
TypeScript, PixiJS e Vite, com servidor Node + SQLite para salvar o progresso e para a sala cooperativa.

![Primeiro turno, 390×844](docs/primeiro-turno-390x844.jpg)

Este projeto é separado do bot de WhatsApp. O repositório
[mhacks-cloud/mundo-das-sombras](https://github.com/mhacks-cloud/mundo-das-sombras) serviu só de referência
para nomes de classes, magias, itens e progressão. Os dados aqui são de demonstração e próprios, e nenhum
arquivo do bot nem dos saves reais é lido ou alterado.

## Rodar localmente

Requer **Node 23.6 ou mais novo** (roda `.ts` direto e usa o `node:sqlite` embutido).

```bash
npm install
npm run dev          # http://localhost:5180  (servidor + Vite com recarga automática)
```

Outros comandos:

| comando | o que faz |
| --- | --- |
| `npm test` | testes do motor: primeiro turno, recompensa única, grimório, patrulha, sala cooperativa e reconexão |
| `npm run build && npm start` | build de produção servido pelo mesmo servidor (porta 5180, ou `PORT`) |
| `npm run build:offline` | prévia estática em `dist-offline/` (só solo + patrulha, save no navegador) |
| `npm run build:artifact` | igual à offline, mas carrega o PixiJS do jsDelivr (usada para publicar a prévia) |
| `npm run sprites` | regenera os sprites em `client/public/assets/` a partir de `tools/` |
| `npm run typecheck` | `tsc --noEmit` |

O banco fica em `data/mundo-das-sombras-visual.sqlite` (ou no caminho de `MDS_DB`). Apague o arquivo para
recomeçar do zero.

### Sessões independentes e convites

- `?perfil=nome` separa jogadores no mesmo navegador (cada perfil tem seu token). Exemplo:
  `http://localhost:5180/?perfil=b`.
- Toque na faixa **Grupo**, depois em **Criar sala**, e mande o link de convite (`?sala=CÓDIGO`) ou o código
  de 6 letras. Quem entra traz a própria ficha e ocupa a vaga da Lia.
- `?offline` força o modo local sem servidor.

## Como se joga

- **Primeira abertura:** já é o turno do Zarathos na Cripta, com a Tempestade Arcana selecionada e mirada
  nos dois esqueletos. **Conjurar** solta os raios.
- **Mover:** toque numa casa para ver o caminho e toque de novo para andar. O canal só se atravessa pela ponte.
- **Magias:** toque num ícone para ver alcance e área, e toque num inimigo para ver a vida dele.
  Tocar de novo no ícone ativo desmarca, e o botão vira **Encerrar**.
- **Ficha:** toque no retrato para abrir ficha, equipamentos e grimório (2 magias preparadas).
- **Primeira vitória:** dá o Cajado do Sino (+6 de ataque), ensina a Lança de Gelo (congela o alvo) e libera
  a **Patrulha**.
- **Patrulha:** o herói joga sozinho com as mesmas regras do jogo manual. Usa a Tempestade quando pega
  dois inimigos e há mana, e o ataque básico contra alvo isolado. Você pode **Assumir no próximo turno**,
  devolver a patrulha, ou **Encerrar após esta incursão** e ver o resumo de XP e itens.
- **Sala cooperativa:** tem chat de verdade, **Marcar casa** (ou toque longo numa casa) para avisar o parceiro,
  e o mesmo tabuleiro e a mesma ordem de turnos para os dois. Escolhas de história ficam na campanha de
  quem criou a sala.

## Arquitetura

```
shared/    motor autoritativo (regras, IA, hub de salas); o mesmo código roda no servidor e na prévia offline
  layout.ts  geometria isométrica do mapa (8×8, canal, ponte, sino)
  data.ts    magias, itens, inimigos, personagem de demonstração e progressão
  rules.ts   caminho (BFS), alcance, área, dano, turnos, eventos para animação
  ai.ts      decisões da patrulha, da Lia e dos esqueletos
  hub.ts     salas solo e cooperativa, validação das ações, recompensas, patrulha, chat e marcações
server/    http + WebSocket (/ws) + SQLite (node:sqlite)
  db.ts      jogadores, fichas, equipamento, inventário, magias e preparo, regiões,
             reward_claims (cada recompensa é entregue uma única vez), campanhas e salas
client/    Vite + PixiJS (tabuleiro) + HTML/CSS (painéis)
tools/     gerador dos sprites (rasterizador próprio e codificador PNG)
tests/     node --test
```

- O servidor é a autoridade: cada ação passa pela validação do turno, do dono da unidade, do alcance, da
  mana e do caminho. O cliente só anima os eventos que recebe.
- Recompensas usam `grantOnce(jogador, chave)` em transação. Recarregar ou reconectar não duplica nada.
- Se um jogador da sala cai, a vez dele espera 5 s. Se ele voltar nesse tempo, continua jogando. Se não
  voltar, a IA joga por ele e avisa no chat.
- Os sprites são arquivos PNG independentes, gerados por código (`npm run sprites`): mago (duas paletas),
  guerreira, esqueleto, piso, lajes, água animada, ponte, paredes, sino, tochas, bases, marcações,
  efeitos, ícones e itens.

## Limitações conhecidas

- Só existe a classe Mago. O convidado usa o mesmo sprite com paleta azul.
- A patrulha só roda enquanto alguém está com o jogo aberto (o servidor pausa sem conexões).
- A prévia offline e o artefato publicado não têm sala cooperativa (precisam do servidor).
- As fontes são as do sistema.
- A barra de magias mostra também o ataque básico (Dardo Arcano) como terceiro ícone.
- Em celulares muito altos (19,5:9) sobra espaço acima e abaixo da sala, porque a cena mantém a escala
  em pixels inteiros.
- Casa, fazenda e chefes de mundo são expansões planejadas e não fazem parte desta versão.
