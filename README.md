# Mundo das Sombras — versão visual

Versão web jogável de **Mundo das Sombras**: escolha um personagem, ande pela **Vila do Sino**, compre
na banca, equipe o que cair nas caçadas e enfrente quatro regiões em combate tático por turnos, em pixel
art isométrica. Feita com TypeScript, PixiJS e Vite, com servidor Node + SQLite para salvar o progresso e
para a sala cooperativa.

| Seus personagens | Vila do Sino, ao lado da banca |
| --- | --- |
| ![Seleção de personagens](docs/01-selecao-de-personagens.jpg) | ![Herói ao lado da Odete, com a banca aberta no painel lateral](docs/02-vila-heroi-na-banca.jpg) |
| **Quadro de caçadas: detalhe com drops** | **Combate no Bosque do Breu** |
| ![Mina das Cinzas: criaturas, recompensas garantidas e saque com chance](docs/03-detalhe-da-caca-com-drops.jpg) | ![Lança de Gelo mirando a Aranha-Mãe](docs/04-combate-bosque-do-breu.jpg) |

Este projeto é separado do bot de WhatsApp. O repositório
[mhacks-cloud/mundo-das-sombras](https://github.com/mhacks-cloud/mundo-das-sombras) serviu só de referência
para nomes de classes, magias, itens e progressão. Mapas, interface, nomes de lugares e personagens da vila,
arte e composição são próprios desta versão. Os dados são de demonstração, e nenhum arquivo do bot nem
dos saves reais dele é lido ou alterado.

## Rodar localmente

Requer **Node 23.6 ou mais novo** (roda `.ts` direto e usa o `node:sqlite` embutido).

```bash
npm install
npm run dev          # http://localhost:5180  (servidor + Vite com recarga automática)
```

| comando | o que faz |
| --- | --- |
| `npm test` | testes do motor: vila, caçadas, recompensa única, dois heróis, regiões, save antigo, patrulha e cooperativo |
| `npm run build && npm start` | build de produção servido pelo mesmo servidor (porta 5180, ou `PORT`) |
| `npm run build:offline` | prévia estática em `dist-offline/` (solo + patrulha, save no navegador) |
| `npm run build:artifact` | igual à offline, mas carrega o PixiJS do jsDelivr (usada para publicar a prévia) |
| `npm run sprites` | regenera os sprites em `client/public/assets/` a partir de `tools/` |
| `npm run typecheck` | `tsc --noEmit` |

O banco fica em `data/mundo-das-sombras-visual.sqlite` (ou no caminho de `MDS_DB`). Um banco da versão
anterior é migrado sozinho na primeira abertura: cada jogador vira uma conta com o mesmo token, e o herói
dela mantém nível, ouro, itens e regiões. Quem já tinha vencido a Cripta encontra o Bosque revelado.

- `?perfil=nome` separa contas no mesmo navegador (cada perfil tem seu token).
- `?sala=CÓDIGO` entra numa sala cooperativa com o herói escolhido.
- `?offline` força o modo local sem servidor.

## Como se joga

**Seus personagens.** Cada conta tem até 6 heróis, cada um com mochila, ouro, equipamento, regiões e
caçadas próprios. O card mostra retrato, nome, classe e nível. Com um herói escolhido, **Entrar no mundo**
leva à vila, ou **Retomar batalha** se ele tiver uma luta ou patrulha em andamento. **Criar personagem** só
oferece classes com combate pronto (por enquanto, o Mago, em três paletas).

**Vila do Sino.** Mesmo ângulo isométrico da cripta, sem turnos. Ande com WASD, setas, clique ou toque.
Tocar num NPC distante faz o herói ir até uma casa livre ao lado dele e então conversar. Oficina, forja,
poço, sino e cercas bloqueiam o caminho.
- **Odete, a mercadora:** Comprar e Vender, com preço, quantidade e saldo depois da troca. Peças equipadas
  não aparecem para venda.
- **Vesna, a batedora**, ou o **portão**: abre o quadro de caçadas.
- **Retrato:** ficha com vida, mana, XP, ouro, atributos, magias e os 4 espaços (arma, armadura, botas,
  acessório). Na mochila, tocar num equipamento mostra a diferença exata de cada atributo. Equipar devolve a
  peça antiga à mochila. No computador, ficha, banca e caçadas abrem num painel lateral, e o herói continua
  à vista. No celular, o botão **Fechar** fica no rodapé.

**Quadro de caçadas.** Mostra para cada região:
- prévia do cenário com as criaturas;
- nível recomendado e como a região é descoberta;
- criaturas com dica de comportamento;
- recompensas garantidas na primeira vitória e saque com a chance de cada criatura (toque no item para ver o
  efeito).

**Iniciar caça** começa a luta. **Patrulhar** aparece depois da primeira vitória manual. Tudo vem das mesmas
tabelas que o servidor usa para montar o encontro e sortear as recompensas.

| região | níveis | cenário e decisões | destaque |
| --- | --- | --- | --- |
| Cripta do Sino | 9–11 | canal com ponte única; a Lia segura a passagem | 1ª vitória: Cajado do Sino + Lança de Gelo; revela o Bosque |
| Bosque do Breu | 12–14 | tronco caído no meio, duas rotas; lobos cercam pelos dois lados; aranhas prendem na teia (−2 de movimento) | Aranha-Mãe: Botas do Batedor (teia tira só 1) |
| Mina das Cinzas | 15–18 | trilhos e vagonetes formam corredores; morcegos voam por cima e mergulham no conjurador; o golem marca a linha da investida um turno antes | Golem: Couraça de Escória. Lança de Gelo cancela a investida |
| Ruínas da Vigília | 19–22 | pilares cortam a linha de visão (sua e dos arqueiros); sentinelas coladas protegem arqueiros (metade do dano) | Vigia do Eclipse: Anel da Vigília (+8 de mana no primeiro acerto de cada encontro) |

Heróis novos (abaixo do nível 10) enfrentam esqueletos rachados na Cripta. No cooperativo, cada jogador
recebe XP, ouro e drops na própria ficha.

**Na batalha.** Poções aparecem na barra de ações e gastam a ação do turno. A prévia de dano usa os mesmos
atributos com equipamento que a batalha. **↩ Recuar** encerra a caçada sem recompensa e leva de volta à vila.

**Fim da caçada.** A vitória mostra XP, ouro e itens, com **Comparar** para equipar o drop na hora, e as
opções **Voltar à vila** (o herói aparece logo depois do portão, perto da banca), **Caçar novamente** e
**Patrulhar**. Derrota ou recuo também oferecem **Voltar à vila**.

**Patrulha.** O herói joga sozinho com as mesmas regras. Você pode **Assumir no próximo turno** ou
**Encerrar após esta incursão**: a incursão termina, a recompensa é registrada uma vez e o herói volta à
vila com o resumo. Recarregar a página no meio da patrulha retoma de onde estava. O botão **Último
resultado** na ficha recupera o que foi registrado.

## Arquitetura

```
shared/    motor autoritativo; o mesmo código roda no servidor e na prévia offline
  layout.ts  geometria isométrica (casa 32×20, tabuleiros n×n)
  maps.ts    mapas das 4 regiões e da vila: terreno, objetos, luzes, NPCs, portão e pontos de interesse
  data.ts    classes, aparências, magias, itens, criaturas, regiões, drops e progressão
  rules.ts   caminho (BFS, voo), alcance com linha de visão, dano, teia, investida, poções, encontros
  ai.ts      decisões da patrulha, da Lia e de cada tipo de criatura
  hub.ts     contas e heróis, vila, loja, equipamento, salas solo e cooperativa, recompensas, patrulha
server/    http + WebSocket (/ws) + SQLite (node:sqlite)
  db.ts      contas, heróis, fichas, inventário, regiões, reward_claims, campanhas, salas, migração
client/    Vite + PixiJS (cenas e vila) + HTML/CSS (seleção, painéis)
tools/     gerador dos sprites (rasterizador próprio e codificador PNG)
tests/     node --test
```

- O servidor é a autoridade: cada ação passa pela validação de turno, dono da unidade, alcance, linha de
  visão, mana e caminho. Compra, venda e troca de equipamento são recusadas durante uma batalha ativa.
- Recompensas usam `grantOnce(herói, chave)` em transação. Recarregar ou reconectar não duplica nada.
- Os 109 sprites são PNGs gerados por código (`npm run sprites`): três magos, guerreira, oito criaturas,
  dois NPCs, pisos e paredes de cada região, construções da vila, objetos, efeitos, ícones e itens.

## Limitações conhecidas

- Só existe a classe Mago. O refinamento dos sprites fica para uma etapa posterior.
- A patrulha só roda enquanto alguém está com o jogo aberto (o servidor pausa sem conexões).
- A prévia offline e o artefato publicado não têm sala cooperativa (precisam do servidor).
- Em telas de baixa densidade a cena usa escala inteira, então pode sobrar margem ao redor do tabuleiro.
- Casa, fazenda e chefes de mundo são expansões planejadas e não fazem parte desta versão.
