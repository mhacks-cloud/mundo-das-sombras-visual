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

Primeiro acesso, no celular:

| Criar personagem | A Lia recebe o herói | Dica da primeira caça |
| --- | --- | --- |
| ![Conta vazia abre a criação: nome, classe com sprite e aparência](docs/05-criar-personagem.jpg) | ![Praça da vila com a Lia, objetivo e seta dourada no portão](docs/06-lia-recebe-o-heroi.jpg) | ![Dica do mago fora do tabuleiro, sem cobrir alvos nem o Conjurar](docs/07-dica-da-primeira-caca.jpg) |

Classes, capítulo e Fundição (celular, 375×812):

| Quatro classes | Arqueiro: linha do Tiro Perfurante | Clérigo: Selo de Vigília |
| --- | --- | --- |
| ![Criação com Mago, Paladino, Arqueiro e Clérigo, cada um com papel e ação básica](docs/08-quatro-classes.jpg) | ![Prévia da linha atravessando os inimigos](docs/09-arqueiro-linha-de-tiro.jpg) | ![As 4 casas consagradas em volta do clérigo](docs/13-clerigo-selo-de-vigilia.jpg) |
| **Recompensa: Equipar ou Guardar** | **O sino toca sozinho** | **Pontos com prévia do valor real** |
| ![Comparação do Arco do Sino com o equipado](docs/10-recompensa-equipar-ou-guardar.jpg) | ![Depois da primeira caça o sino da praça toca e a Lia chama](docs/11-capitulo-o-sino-toca-sozinho.jpg) | ![Espírito +1 mostra Graça 70→72 e Potência 0→1 antes de confirmar](docs/15-pontos-e-talentos.jpg) |
| **Oficina do Ivo** | **Fundição: aviso dos pisos** | **Fundição: alavanca e faixa segura** |
| ![Receita comparada ao equipado, materiais com onde achar e o que falta](docs/16-oficina-do-ivo.jpg) | ![Pisos listrados avisam onde o fogo cai no próximo turno](docs/12-fundicao-aviso-dos-pisos.jpg) | ![Casas seguras marcadas depois de puxar a alavanca](docs/14-fundicao-alavanca-faixa-segura.jpg) |

| Cooperativo: sala com código e Pronto | Cooperativo: recompensa de cada um |
| --- | --- |
| ![Sala TYCNGQ com o anfitrião, a arqueira Pronto e a mensagem do chat](docs/17-cooperativo-sala.jpg) | ![A arqueira vê o próprio Arco do Sino e o que o parceiro recebeu](docs/18-cooperativo-recompensas-individuais.jpg) |

Este projeto é separado do bot de WhatsApp. O repositório
[mhacks-cloud/mundo-das-sombras](https://github.com/mhacks-cloud/mundo-das-sombras) serviu só de referência
para nomes de classes, magias, itens e progressão. Mapas, interface, nomes de lugares e personagens da vila,
arte e composição são próprios desta versão. Os dados são de demonstração, e nenhum arquivo do bot nem
dos saves reais dele é lido ou alterado.

## Fase 5 — Dark Fantasy (branch `feature/fase-5-dark-fantasy`)

| Coração do Breu: o Ancião e os brotos | Charco dos Vaga-lumes |
| --- | --- |
| ![Chefe do Bosque do Breu com um broto invocado](docs/screenshots/fase5-coracao-chefe.jpg) | ![Lodo, cobra e vespa do Breu; cena ocupa a área do tabuleiro](docs/screenshots/fase5-charco-batalha.jpg) |
| **Tática do modo ocioso** | **Bestiário** |
| ![Modo manual, semiautomático ou automático com poções, alvo, reserva e recuo](docs/screenshots/fase5-tatica.jpg) | ![Criaturas reveladas, silhuetas e ficha do Ancião](docs/screenshots/fase5-bestiario.jpg) |
| **Cemitério: Sentença das Lápides** | **Cemitério: Capela Profanada** |
| ![O Guardião marca o quadrado 3×3 em volta do Healer, a 4 casas dele](docs/screenshots/fase5-cemiterio-sentenca.jpg) | ![Cultista, escudeiro, alma penada e espectro entre bancos, estátuas e o altar](docs/screenshots/fase5-cemiterio-capela.jpg) |
| **Cemitério: Ossário** | **Cemitério no quadro de caçadas** |
| ![A vala de ossos corta o tabuleiro; só as tábuas atravessam](docs/screenshots/fase5-cemiterio-ossario.jpg) | ![Detalhe do Campo das Lápides com a prévia do cenário](docs/screenshots/fase5-cemiterio-quadro.jpg) |
| **Minas: Feixe Prismático** | **Minas: Galeria dos Veios** |
| ![O Colosso marca a linha e a coluna do Healer; o cristal alto corta a linha](docs/screenshots/fase5-cristal-feixe.jpg) | ![Kobolds e o fundibulário entre escoras, cristais, trilho e vagonete](docs/screenshots/fase5-cristal-veios.jpg) |
| **Minas: Fenda Prismática** | **Minas: Lago do Geodo** |
| ![A fenda corta o tabuleiro na diagonal; só as tábuas atravessam](docs/screenshots/fase5-cristal-fenda.jpg) | ![Lago subterrâneo, minerador, elemental, lapidador e drusa](docs/screenshots/fase5-cristal-geodo.jpg) |
| **Pântano: Golfada Corrosiva** | **Pântano: Brejo das Febres** |
| ![A Hidra marca uma faixa de 3 casas na direção do Healer; a cabana sobre palafitas ao fundo](docs/screenshots/fase5-pantano-golfada.jpg) | ![Duendes do lodo e a larva entre árvores mortas, juncos e água parada](docs/screenshots/fase5-pantano-brejo.jpg) |
| **Pântano: Mangue Afogado** | **Pântano: Fossa Pestilenta** |
| ![O canal corta o tabuleiro; só as passarelas atravessam](docs/screenshots/fase5-pantano-mangue.jpg) | ![Poças tóxicas, totens de caveira, bruto, xamã e mandrágora](docs/screenshots/fase5-pantano-fossa.jpg) |
| **Montanhas: Nevasca** | **Montanhas: Passo da Nevasca** |
| ![O Wyrm abre as asas e marca de vermelho o anel a 2–3 casas dele; os pilares de gelo abrigam](docs/screenshots/fase5-inverno-nevasca.jpg) | ![Lobos e o kobold entre pinheiros nevados, rochas e um pilar de gelo](docs/screenshots/fase5-inverno-passo.jpg) |
| **Montanhas: Fortim Soterrado** | **Montanhas: Geleira Partida** |
| ![Colunas quebradas, braseiros acesos, sentinela, lobo e o elemental da nevasca](docs/screenshots/fase5-inverno-fortim.jpg) | ![A fenda da geleira corta o tabuleiro; só as pontes atravessam](docs/screenshots/fase5-inverno-geleira.jpg) |
| **Deserto: Julgamento Solar** | **Deserto: Dunas Escaldantes** |
| ![O Faraó ergue o cetro e marca as quatro diagonais; o obelisco corta uma delas](docs/screenshots/fase5-deserto-julgamento.jpg) | ![Chacais e o lanceiro entre palmeiras e rochas de arenito, pirâmides e sol baixo ao fundo](docs/screenshots/fase5-deserto-dunas.jpg) |
| **Deserto: Oásis Seco** | **Deserto: Galeria das Tumbas** |
| ![O lago do oásis no meio do tabuleiro, sentinela anúbio, múmia e chacal](docs/screenshots/fase5-deserto-oasis.jpg) | ![A faixa de areia movediça corta a galeria; só as lajes atravessam](docs/screenshots/fase5-deserto-galeria.jpg) |

- **Seis classes:** Cavaleiro (antigo Paladino), Mago, Arqueiro, Healer (antigo Clérigo), Assassino e Necromante.
  Os ids salvos continuam `paladino` e `clerigo`, então personagens antigos carregam sem perder nada.
- **Bosque do Breu (níveis 1–10):** Trilha das Raízes, Charco dos Vaga-lumes, Ninho de Espinhos e a arena do chefe
  Coração do Breu. São 14 criaturas com comportamentos próprios: flanqueia, investe, voa, atira, conjura, cura
  aliados, protege, fica enraizada, invoca, e o chefe ancestral marca a área antes de esmagar. Há variantes elite
  (Rei Lodo, Goblin Chefe) que só aparecem ao repetir, além de materiais e equipamento próprios, luz, névoa,
  partículas e primeiro plano.
- **Cemitério dos Esquecidos (níveis 11–20):** revelado pela vitória sobre o Ancião (o Coração abre a Clareira e o
  Cemitério). Campo das Lápides, Capela Profanada, Ossário e o Mausoléu do Guardião. São 10 criaturas mortas-vivas
  (fracas a luz e fogo, resistentes a sombra e veneno), duas elites que só aparecem ao repetir (Cavaleiro Ossudo,
  Sacerdote Necrófago, que ergue mortos), o Morto Erguido invocado e o chefe **Guardião das Lápides**: a
  **Sentença das Lápides** marca 9 casas em volta de um herói a até 5 casas, mesmo longe do chefe, e esmaga no
  turno seguinte; ele também ergue mortos das covas. Cinco materiais e cinco equipamentos novos; cenário próprio
  (lápides, covas abertas, velas, estátuas, bancos, altar, mausoléu, vala de ossos), névoa rasteira, almas e luar.
- **Minas de Cristal (níveis 21–30):** reveladas pela vitória sobre o Guardião, no Mausoléu. Galeria dos Veios,
  Fenda Prismática, Lago do Geodo e a Câmara do Colosso. São 10 criaturas (kobolds mineiro e fundibulário, morcego
  prismático, escorpião das galerias, couraçado de quartzo, drusa viva, lagarto de cristal, elemental de cristal,
  lapidador sombrio, minerador corrompido); as de cristal racham com raio e quase não sentem gelo. Duas elites só
  aparecem ao repetir (Golem de Safira, Matriz de Cristal, que faz brotar gosmas), a Gosma de Quartzo invocada e o
  chefe **Colosso de Quartzo**: o **Feixe Prismático** marca a linha e a coluna inteiras de um herói a até 6 casas e
  dispara no turno seguinte. Cristais altos, escoras e rochas barram o feixe, então dá para sair da cruz ou se
  esconder atrás de um cristal. Cinco materiais e cinco equipamentos novos; cenário próprio (parede da caverna com
  escoras e veios, cristais altos e baixos, rochas de minério, trilhos, vagonetes, lampiões, geodo gigante, fenda e
  lago subterrâneo animado), estalactites, poeira caindo do teto e cristais que cintilam.
- **Pântano da Corrupção (níveis 31–40):** revelado pela vitória sobre o Colosso, na Câmara. Brejo das Febres,
  Mangue Afogado, Fossa Pestilenta e o Covil da Hidra. São 10 criaturas (duende do lodo, abutre carniceiro, larva
  do brejo, tartaruga musgosa, flor-cadáver, alma afogada, lagarto do brejo, mandrágora, xamã da podridão, bruto do
  charco); as do pântano quase não sentem veneno e queimam com fogo. Duas elites só aparecem ao repetir (Tronco
  Afogado, Sacerdote da Corrupção, que faz subir bolhas), a Bolha de Lodo invocada e o chefe **Hidra Podre**: a
  **Golfada Corrosiva** marca uma faixa de 3 casas de largura e 5 de comprimento saindo da Hidra na direção de um
  herói e golfa no turno seguinte, com dano e veneno. Árvores mortas e totens barram a golfada. Cinco materiais e
  cinco equipamentos novos; cenário próprio (água parada animada, poças tóxicas que borbulham, árvores mortas,
  totens de caveira, juncos, cogumelos, troncos caídos, cabana sobre palafitas), musgo pendurado, gás verde,
  esporos e moscas. Quando uma peça grande, como a Hidra, fica na frente do herói, ela fica translúcida.
- **Montanhas do Inverno Eterno (níveis 41–50):** reveladas pela vitória sobre a Hidra, no Covil. Passo da Nevasca,
  Fortim Soterrado, Geleira Partida e o Ninho do Wyrm. São 10 criaturas (lobo da nevasca, gárgula da geleira,
  sentinela congelada, alce da montanha, kobold da geada, elemental da nevasca, tigre das neves, xamã da geada,
  serpe glacial, yeti); as do gelo quase não sentem gelo e queimam com fogo. Duas elites só aparecem ao repetir
  (Golem de Gelo, Arauto do Inverno, que faz brotar gelo vivo), o Gelo Vivo invocado e o chefe **Wyrm de Gelo**: a
  **Nevasca** marca um anel de 2 a 3 casas em volta do Wyrm e sopra no turno seguinte, com dano, e quem foi pego
  fica enregelado (−2 de movimento). Colar no Wyrm, ficar longe ou se esconder atrás de um pinheiro ou de um pilar
  de gelo escapa. Cinco materiais e cinco equipamentos novos; cenário próprio (neve pisada, fenda da geleira com
  pontes, pinheiros nevados, pilares de gelo, rochas e montes de neve, colunas do fortim, braseiros acesos, portão
  em ruínas), picos nevados com aurora ao fundo, pingentes de gelo, neve caindo com vento e névoa branca.
- **Deserto dos Reis Perdidos (níveis 51–60):** revelado pela vitória sobre o Wyrm, no Ninho. Dunas Escaldantes,
  Oásis Seco, Galeria das Tumbas e a Câmara do Faraó. São 10 criaturas (chacal da areia, guardião alado, múmia,
  sentinela anúbio, escorpião gigante, lanceiro das dunas, minotauro da tumba, elemental de areia, embalsamador, alma
  real); as de areia sentem pouco fogo e muito gelo, e os mortos-vivos temem a luz. Duas elites só aparecem ao repetir
  (Golem de Arenito, Rainha das Areias, que faz subir areia viva), a Areia Viva invocada e o chefe **Faraó Sem Nome**:
  o **Julgamento Solar** marca as quatro diagonais a partir dele, até 4 casas, e no turno seguinte o sol negro acerta
  quem ficou nelas; o Faraó recupera metade do dano como vida. Sair andando em linha reta ou se esconder atrás de um
  obelisco escapa. Cinco materiais e cinco equipamentos novos; cenário próprio (areia com marcas de vento, lajes de
  arenito das tumbas, lago do oásis e areia movediça animados, obeliscos de ponta dourada, palmeiras, estátuas de
  chacal, rochas, dunas baixas, sarcófagos, jarros e o trono do Faraó), dunas e pirâmides ao entardecer do lado de
  fora, paredes com hieróglifos dentro das tumbas, areia soprada pelo vento e poeira dourada.
- **Catálogo central** (`shared/catalog.ts`): as 10 zonas dos níveis 1–100, as criaturas e os atributos por papel e
  nível (`statsAt`), com variante elite. As arenas são montadas por dados (`spawns`). O Breu, o Cemitério, as Minas,
  o Pântano, as Montanhas e o Deserto estão prontos; as outras quatro zonas aparecem no mapa do mundo como "em preparação".
- **Modo de combate** (ficha → Tática):
  - **Manual:** você joga todos os turnos.
  - **Semiautomática:** "Lutar por mim" entrega os turnos desta caçada à IA, que para no resultado.
  - **Automática:** patrulha, que luta e repete as caçadas.
  - Opções: poção de vida e de recurso, cura de aliados (Healer), reserva de recurso, alvo preferido, recuo com
    vida baixa, repetir caçadas, e uso de cada habilidade (prioridade, normal ou nunca).
  - Também na Tática: efeitos visuais reduzidos para aparelhos fracos.
- **Bestiário** (ficha → Bestiário):
  - Cobre as 82 criaturas: 1 derrota revela a criatura, 5 mostram atributos e resistências, 10 mostram os drops.
  - Saves antigos já registram as criaturas das regiões vencidas.
- **Assets:**
  - O manifesto v2 (`client/public/assets/manifest.json`, 452 sprites) separa os sprites por categoria, com ajuste
    fino por sprite (âncora, escala, sombra, altura, caixa de toque) vindo de `art/sprite-tuning.json`.
  - A ferramenta de sprites fica em `/sprites.html` no modo dev.
  - O que ainda falta de arte está em [docs/assets-pendentes.md](docs/assets-pendentes.md).

## Fase 6 — Editor de Mundo (branch `feature/fase-6-editor-de-mundo`)

Editor visual de mapas dentro do próprio jogo, só para administradores. Ele usa o mesmo renderizador isométrico
do jogo, e todos os 30 mapas (a vila e as 29 arenas) podem ser editados sem mexer em código.

| Vila do Sino com a visão de colisão | Arena da Trilha: pontos de criaturas |
| --- | --- |
| ![Editor com catálogo, camadas, cena e propriedades; verde andável, vermelho bloqueado, azul interação, roxo portal](docs/editor/01-vila-colisoes.jpg) | ![Javali do Breu selecionado: quantidade, respawn, níveis, condição, área de movimento](docs/editor/02-arena-criaturas.jpg) |
| **Teste da arena, sem recompensas** | **Mapa criado no editor, aberto pelo portal da vila** |
| ![Faixa TESTE DO EDITOR sobre a batalha com o rascunho](docs/editor/03-teste-arena.jpg) | ![Trilha do Norte no jogo, com NPC e árvores colocados no editor](docs/editor/04-mapa-novo-no-jogo.jpg) |
| **Luz, vaga-lumes, neblina e terreno elevado** | **Histórico de versões** |
| ![Tocha, efeitos ambientais e casas elevadas](docs/editor/05-luzes-efeitos-altura.jpg) | ![Rascunhos, salvamento automático, publicação e criação, cada um restaurável](docs/editor/06-historico.jpg) |

![Lista de mapas por região, com miniaturas](docs/editor/07-mapas.jpg)

**Acesso.**
- O editor abre pelo botão **Editor** na barra da vila, ou com **F8**. O botão só aparece para administradores.
- Para tornar uma conta administradora:
  ```bash
  node tools/admin.ts listar                    # heróis e contas (nunca mostra tokens)
  node tools/admin.ts conceder <herói|conta>     # vale para a conta dona do herói
  node tools/admin.ts revogar <herói|conta>
  ```
  Use `MDS_DB=...` para escolher outro banco.
- Cada rota `/api/editor/*` e cada operação de editor no WebSocket confere no servidor se a conta é administradora:
  sem sessão a resposta é 401, e um jogador comum recebe 403.
- Enquanto o editor está aberto, a vila fica pausada (caminhada e patrulha dos NPCs).
- O editor trabalha num **rascunho**: nada muda para os jogadores até alguém **publicar**.

**Layout.**
- Barra superior: escolher, criar, duplicar, renomear e excluir mapas; desfazer e refazer; grade, encaixe e
  colisões; histórico; exportar e importar JSON; salvar, publicar, testar e sair.
- Esquerda: ferramentas, camadas (olho e cadeado) e o catálogo.
  - Pisos, Terrenos, Construções, Natureza, Decorações, Obstáculos, NPCs, Monstros, Chefes, Iluminação, Partículas
    e Objetos interativos.
  - Miniaturas, busca e importação de PNG.
- Centro: a cena real, com zoom na roda do mouse e câmera no botão do meio ou direito.
- Direita: propriedades do item selecionado ou do mapa.

**Ferramentas.**
- **Pisos:** pincel (1, 2, 3 ou 5 casas), borracha, balde, substituir um piso por outro em todo o mapa e copiar e
  colar áreas (piso, altura e colisão). São duas camadas, terreno e piso de cima (tábuas, trilhos).
- **Altura:** a altura visual vai de 0 a 4, e as peças sobem junto.
- **Colisão:** pinta andável, parede, pilar, água, mureta ou ponte, sem mexer no visual. A visão de colisão
  mostra verde (andável), vermelho (bloqueado), azul (interação), amarelo (criaturas e vagas) e roxo (portal).
- **Objetos:** posição na grade ou livre (Alt ao colocar, ou desligando Encaixe).
  - Propriedades: X/Y, altura, escala, rotação, opacidade, quadro, espelhar, profundidade, camada, colisão e âncora.
  - Seleção múltipla (Shift ou arrastar no vazio), mover em grupo, setas para ajuste fino, Ctrl+D duplica.
- **NPCs:**
  - Nome, sprite, direção, casa de conversa e área de interação.
  - Funções: Banca, quadro de caçadas, Oficina, Lia ou conversa com fala própria.
  - Pontos de patrulha, só para NPCs de conversa.
  - Os quatro NPCs da vila mantêm a função e não podem ser excluídos (missões, loja, tutorial e capítulo dependem
    deles).
- **Criaturas (arenas):** tipo (Monstros ou Chefes do catálogo), quantidade, níveis mínimo e máximo, respawn em
  rodadas, área de movimento, grupo, condição (sempre, só na primeira vitória, só ao repetir), grupo mínimo, chance,
  chance de elite e variante.
- **Luzes e ambiente:**
  - Luzes: brilho, tocha, lampião e chama azul, soltas numa casa ou presas na parede. Cada uma tem cor, raio,
    intensidade, opacidade e tremor.
  - Efeitos: neblina, chuva, neve, vaga-lumes, folhas, brasas, magia, areia, poeira, esporos e almas, cada um com
    quantidade, velocidade, opacidade e cor.
- **Mapa:**
  - Nome, região (grupo da lista), faixa de níveis, tema, atmosfera, paredes e lajes.
  - Tamanho de 6 a 16 nos mapas de andar.
  - Entradas, portais (para as caçadas ou para outro mapa de andar) e áreas de interação (texto, loja, oficina ou
    caçadas).
  - Uma arena nova pode substituir a arena de uma região.

**Salvar e publicar.**
- Cada mapa é um documento JSON (`shared/mapdoc.ts`) guardado na tabela `map_docs`, com rascunho e publicado.
- O histórico fica em `map_versions` e inclui:
  - a conversão do mapa original;
  - os rascunhos;
  - os salvamentos automáticos (a cada 30 s, os últimos 20);
  - as publicações e a cópia da versão publicada anterior;
  - as importações, as restaurações e as exclusões.
- O servidor valida tudo antes de salvar e de publicar: tamanhos, casas, sprites existentes, criaturas do catálogo,
  ids únicos, vagas da arena, entradas e portais.
  - Campos desconhecidos são descartados, e um documento inválido volta com a lista de problemas.
  - Duas janelas editando o mesmo mapa não se sobrescrevem: a mais antiga recebe um aviso.
- Publicar vale na hora para todos os jogadores e continua valendo depois de reiniciar o servidor.
- Quem está lutando numa arena republicada termina a luta no mapa antigo, e a próxima luta já usa o novo.
- **Restaurar o original do jogo** volta o mapa ao código. Um mapa igual ao original volta a acompanhar as
  atualizações do código.
- **Excluir** pede o id digitado, guarda uma cópia e recusa:
  - mapas do jogo;
  - mapas usados por portais ou que substituem uma arena.

**Assets.**
- O botão **+ PNG** importa um PNG com transparência (até 1024×1024, com os quadros lado a lado). O servidor confere
  a assinatura, os blocos e o canal alfa.
- O asset recebe nome, categoria, âncora e escala, entra no catálogo na hora e pode ser usado logo em seguida.
- Os arquivos ficam em `data/editor-assets/<banco>/`, fora do Git.
- Excluir um asset pede confirmação e só funciona se nenhum mapa (rascunho ou publicado) o usa.
- Importe só arte própria ou com licença que permita uso e redistribuição.

**Testar.**
- Mapa de andar: o herói anda pelo rascunho, fala com os NPCs e usa os portais.
- Arena: abre uma sala de teste com o rascunho, com colisões, criaturas e combate de verdade.
- Nos dois casos o servidor não concede XP, ouro nem itens, não gasta poções e não salva a sala. Loja, oficina,
  contratação e progresso ficam bloqueados.
- **Voltar ao editor** retoma o mapa sem perder nada.

**Atalhos:**

| tecla | ação |
| --- | --- |
| F8 | abrir e fechar |
| V | selecionar |
| B | pincel |
| E | borracha |
| G | grade |
| Delete | excluir |
| Ctrl+D | duplicar |
| Ctrl+Z | desfazer |
| Ctrl+Y | refazer |
| Ctrl+C | copiar |
| Ctrl+V | colar |
| Ctrl+S | salvar |
| Esc | cancelar ou desmarcar |

**Migração.**
- Na primeira abertura, os 30 mapas do código viram documentos, com aparência, posições, colisões, NPCs e criaturas
  preservados.
- Os testes conferem, mapa a mapa, a colisão de cada casa, as vagas, as áreas de surgimento, os objetivos e os NPCs.
- Enquanto não são editados, os mapas continuam acompanhando o código.

**Limitações do editor.**
- As arenas têm 8×8 casas, porque o motor de combate usa esse tamanho fixo. Os mapas de andar vão de 6 a 16.
- Nos mapas convertidos, a colisão de árvores, casas e muros está na camada de colisão. Mover um desses objetos
  não leva junto a casa bloqueada: ajuste com o pincel de Colisão. Objetos novos usam a opção “Colisão” e
  acompanham o objeto.
- As arenas da Cripta, da Clareira, da Mina, das Ruínas e da Fundição continuam com o encontro roteirizado (tutorial,
  capítulo, alavancas). Isso muda quando você adiciona criaturas pelo catálogo.
- Lojas, receitas e missões continuam definidas no jogo. O editor liga um NPC a elas pela função, mas não cria lojas
  ou missões novas.
- Alguns mapas do código já tinham objetos com um quadro que o sprite não possui (por exemplo, os carrinhos da Mina),
  e eles nunca apareceram no jogo. O editor preserva isso e marca “quadro inexistente” nas propriedades.
- A interface do editor foi feita para computador (a partir de ~1100 px de largura).

## Rodar localmente

Requer **Node 23.6 ou mais novo** (roda `.ts` direto e usa o `node:sqlite` embutido).

```bash
npm install
npm run dev          # http://localhost:5180  (servidor + Vite com recarga automática)
```

| comando | o que faz |
| --- | --- |
| `npm test` | testes do motor: tutorial, vila, caçadas, recompensa única, save antigo, patrulha, as 6 classes, Lia, pontos e talentos, oficina, capítulo, Fundição, grupo de 4 e, da fase 5, catálogo, arenas do Breu, invocação, elites, migração, tática da IA, semiautomático, recuo, bestiário, manifesto (imagens quebradas) e ordem de desenho; do Cemitério, catálogo e arte, mapas sem casas isoladas, arenas, Sentença das Lápides, mortos erguidos, desbloqueio pelo Coração (com save antigo) e o fluxo pelo hub; das Minas, catálogo e arte, arenas, Feixe Prismático (cristais barram o feixe), gosmas de quartzo, desbloqueio pelo Mausoléu (com save antigo) e o Feixe recusado para humanos; do Pântano, catálogo e arte (nenhum recorte repetido), arenas e o canal do Mangue, Golfada Corrosiva (árvores barram, dano e veneno), bolhas de lodo, desbloqueio pelo Colosso (com save antigo) e a Golfada recusada para humanos; das Montanhas, catálogo e arte, arenas e a fenda da Geleira, Nevasca (anel de 2 a 3 casas, pilares de gelo abrigam, dano e enregelar), gelo vivo, desbloqueio pela Hidra (com save antigo) e a Nevasca recusada para humanos; do Deserto, catálogo e arte, arenas, o lago do Oásis e a areia movediça da Galeria, Julgamento Solar (quatro diagonais, obelisco barra, dano e cura do Faraó), areia viva, desbloqueio pelo Wyrm (com save antigo) e o Julgamento recusado para humanos; do Editor de Mundo, migração dos 30 mapas, validação, permissões da API (401/403), rascunho, publicação e reinício, portais e dependências, assets PNG, teste sem recompensas e luta em andamento durante uma publicação |
| `node tools/sim.ts [n] [breu\|cemiterio\|cristal\|pantano\|inverno\|deserto]` | simulação de balanceamento: primeira Cripta de cada classe, as arenas das Minas e do Cemitério (com grupos de 2 a 4 no chefe) e as 4 do Breu (primeira vez e repetindo), cada região perto do nível (sozinho e com a Lia), XP/hora da patrulha e grupos de 2 a 4 |
| `node tools/trace.ts <região> <classe> <nível>` | mostra, turno a turno, o que a IA decidiu e por quê |
| `node tools/admin.ts listar\|conceder\|revogar` | administradores do Editor de Mundo (`MDS_DB` escolhe o banco) |
| `npm run build && npm start` | build de produção servido pelo mesmo servidor (porta 5180, ou `PORT`) |
| `npm run build:offline` | prévia estática em `dist-offline/` (solo + patrulha, save no navegador) |
| `npm run build:artifact` | igual à offline, mas carrega o PixiJS do jsDelivr (usada para publicar a prévia) |
| `npm run sprites` | regenera os sprites e o manifesto em `client/public/assets/` a partir de `tools/` e `art/` |
| `npm run typecheck` | `tsc --noEmit` |

O banco fica em `data/mundo-das-sombras-visual.sqlite` (ou no caminho de `MDS_DB`). Um banco da versão
anterior é migrado sozinho na primeira abertura: cada jogador vira uma conta com o mesmo token, e o herói
dela mantém nível, ouro, itens e regiões. Quem já tinha vencido a Cripta encontra o Bosque revelado.

- `?perfil=nome` separa contas no mesmo navegador (cada perfil tem seu token).
- `?sala=CÓDIGO` entra numa sala cooperativa com o herói escolhido.
- `?offline` força o modo local sem servidor.

**Jogar online (servidor com sala cooperativa):**

```bash
npm install
npm run build && npm start                         # http://localhost:5180
PORT=8080 MDS_DB=/caminho/jogo.sqlite npm start    # outra porta ou outro banco
MDS_TURN_LIMIT=60000 npm start                     # limite de turno do grupo, em ms (padrão 90000)
```

Os amigos abrem o mesmo endereço (na rede local ou por um túnel), criam o herói e entram com o código da
sala em **Companhia → Amigos**, ou direto por `?sala=CÓDIGO`. No PowerShell, defina as variáveis antes:
`$env:MDS_DB="D:/jogo.sqlite"; npm start`.

## Como se joga

**Primeiro acesso.** Uma conta vazia abre direto em **Criar personagem**: nome, classe (com o sprite e
como ela luta) e aparência. **Começar aventura** cria o herói e o coloca na praça, ao lado da Lia. Daí o
início segue em passos, uma dica por vez numa faixa entre o tabuleiro e a ficha, que nunca cobre alvos
nem o botão de ação:

1. **Portão.** A Lia cumprimenta o herói pelo nome e o objetivo é ir até o portão de caçadas, marcado por
   uma seta dourada. Andar até lá ou tocar em **Caçadas** conta igual.
2. **Primeira caça.** O quadro abre na Cripta do Sino em destaque: esqueletos, nível recomendado e o que a
   primeira vitória rende. A luta é manual e sozinha, e a dica depende da classe e da posição (para o
   mago: tocar no esqueleto e depois em Conjurar). Ela some quando o herói age. Se perder, **Tentar
   novamente** traz esqueletos mais fracos.
3. **Volta e Odete.** A vitória mostra o ouro, a XP e os itens recebidos, e oferece **Voltar à vila**; a
   patrulha fica liberada para depois. Na vila, a Lia apresenta a banca de toldo listrado, e a banca e a
   Odete ficam marcadas. A banca abre em Comprar e Vender com a Poção de Vida em destaque. A visita conclui
   o tutorial; comprar ou vender é opcional.

A etapa fica salva na ficha de cada herói (coluna `tutorial`, só avança). Fechar o jogo no meio da luta ou
entre a vitória e a Odete retoma no ponto certo. **Pular tutorial** encerra tudo de uma vez. Heróis que já
existiam, como o Zarathos, entram como antes, com o progresso e a patrulha que já tinham.

**Seus personagens.** Cada conta tem até 6 heróis, cada um com mochila, ouro, equipamento, regiões e
caçadas próprios. O card mostra retrato, nome, classe e nível. Com um herói escolhido, **Entrar no mundo**
leva à vila, **Retomar batalha** volta a uma luta ou patrulha em andamento e **Retomar aventura** continua
o tutorial de um herói novo. **Criar personagem** oferece as quatro classes,
cada uma em três paletas.

**Classes.** O card mostra sprite, papel, ação básica (ícone e verbo) e o que o herói recebe no nível 1.
Cada classe tem equipamento inicial próprio, recurso próprio e uma regra de patrulha, e todas vencem a
primeira Cripta sozinhas. Heróis antigos continuam com classe, magias e itens.

| classe | papel | recurso | ações | na patrulha |
| --- | --- | --- | --- | --- |
| Mago | controle à distância | mana | Tempestade Arcana (cruz), Barreira, Lança de Gelo, Dardo Arcano | Tempestade quando dois inimigos se juntam |
| Paladino | linha de frente | fé | Erguer Escudo, Provocar (marca e turnos visíveis; chefe preparando golpe resiste), Golpe de Espada | provoca quem ameaça um aliado e segura a passagem |
| Arqueiro | atirador | fôlego | Disparo, Tiro Perfurante (linha até o primeiro pilar, mostrada antes), Passo Ágil (não gasta a ação) | perfura quando dois ficam em linha, salta para longe de quem chega perto |
| Clérigo | suporte | graça | Curar, Selo de Vigília (4 casas, −30% de dano e cura no turno), Raio de Luz | sela a posição, cura abaixo de metade da vida |

Na luta, a primeira vez aparece uma dica da classe, que muda conforme o talento escolhido.

**Companhia.** Toda caçada mostra **Companhia: Solo · Alterar**. A primeira é sempre solo. A Lia pode ser
contratada uma vez por 120 de ouro: antes de confirmar aparecem o preço, o saldo depois e o que ela faz, e
depois disso você escolhe a cada saída se ela vai. **Amigos** abre uma sala por código (até 4); fica
marcado como "só no servidor" na prévia offline. O quadro mostra a composição do grupo.

**Pontos e talentos.** 1 ponto de atributo por nível depois do 1 (Poder, Vigor, Espírito) e 1 ponto de
talento nos níveis 10, 20 e 30, um por faixa. A aba **Pontos** mostra o valor real que muda antes de
confirmar (ex.: Ataque 18 → 20), usando o mesmo cálculo da batalha e da ficha. Na vila a redistribuição é
livre. Talentos que mudam o tabuleiro vêm com diagrama (a Tempestade Ampla passa da cruz de 5 casas ao
quadrado de 9). Saves antigos recebem os pontos do nível que já têm, sem duplicar ao recarregar.

**Oficina do Ivo.** Cada receita mostra o resultado comparado ao que está equipado, os materiais (tem /
precisa) e onde achar cada um, com a chance de drop. Forjar é atômico: ouro e materiais saem juntos ou
nada muda. A peça pronta abre com **Equipar** ou **Guardar**, como os drops das caçadas. Peças de outra
classe ficam no fim da lista, marcadas.

**Capítulo: o Sino Partido.** Depois da primeira caçada o sino da praça toca sozinho. A Lia reconhece a
marca no bronze e manda o herói ao Ivo, que investiga. Cada região ganha um objetivo no canto do
tabuleiro: Cripta, chegar ao sino; Bosque, abrir caminho pelas teias; Mina, não ser pego pela investida do
golem; Ruínas, usar os pilares contra o Vigia. Com as quatro pistas a **Fundição do Sino Partido** é
revelada. Saves antigos recebem as pistas das regiões que já venceram.

**Fundição do Sino Partido (23–30).** Dois encontros e o chefe, em sequência (a vida volta só em parte). Quem cai num encontro pode **tentar de novo aquele mesmo encontro** com a vida cheia; voltar à vila recomeça do primeiro.
Os pisos de fundição avisam uma rodada antes: casas listradas laranja e preto com "!", e um aviso em texto
acima da barra. Uma alavanca ao lado do herói abre uma faixa segura (casas ciano com ✓) e expõe o chefe
(+50% de dano). Todas as classes vencem sozinhas. A primeira vitória dá a receita do Badalo Partido e
refunde o sino da praça, que aparece novo na vila.

**Cooperativo (até 4).** Sala com código; cada vaga mostra classe, nível e **Pronto**. Cada jogador usa a
própria ficha e mochila, recebe XP, ouro e drops na própria conta e conversa no chat do grupo. O servidor
valida a vez, a composição e o limite: o quinto é recusado. Quem recarrega volta para a mesma vaga; quem
não joga dentro do limite de turno tem a vez jogada automaticamente. As caçadas trazem mais criaturas e
mais vida conforme o grupo (1 a 4). O **Desafio da Fundição** é para 2 a 4 jogadores, sem a Lia: o Sino
Partido só sente o golpe quando uma alavanca o expõe, então alguém puxa e alguém guarda. O prêmio é a
receita da Insígnia da Fundição.

**Vila do Sino.** Mesmo ângulo isométrico da cripta, sem turnos. Ande com WASD, setas, clique ou toque.
Tocar num NPC distante faz o herói ir até uma casa livre ao lado dele e então conversar. Oficina, forja,
poço, sino e cercas bloqueiam o caminho.
- **Odete, a mercadora:** Comprar e Vender, com preço, quantidade e saldo depois da troca. Peças equipadas
  não aparecem para venda.
- **Vesna, a batedora**, ou o **portão**: abre o quadro de caçadas.
- **Lia**, na praça: lembra o próximo passo do tutorial.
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
| Cripta do Sino | 9–11 | canal com ponte única; quem segura a ponte controla a luta | 1ª vitória: Cajado do Sino + Lança de Gelo; revela o Bosque |
| Bosque do Breu | 12–14 | tronco caído no meio, duas rotas; lobos cercam pelos dois lados; aranhas prendem na teia (−2 de movimento) | Aranha-Mãe: Botas do Batedor (teia tira só 1) |
| Mina das Cinzas | 15–18 | trilhos e vagonetes formam corredores; morcegos voam por cima e mergulham no conjurador; o golem marca a linha da investida um turno antes | Golem: Couraça de Escória. Lança de Gelo cancela a investida |
| Ruínas da Vigília | 19–22 | pilares cortam a linha de visão (sua e dos arqueiros); sentinelas coladas protegem arqueiros (metade do dano) | Vigia do Eclipse: Anel da Vigília (+8 de mana no primeiro acerto de cada encontro) |
| Fundição do Sino Partido | 23–30 | pisos que avisam e descarregam; alavancas abrem faixa segura; escória e fagulhas; o Sino Partido prepara a Badalada | 1ª vitória: receita do Badalo Partido, sino da vila refundido |

**Balanceamento (`node tools/sim.ts`, medido até o nível 30).** Todas as classes vencem a primeira Cripta
e cada região perto do nível sozinhas (100% nas simulações; com a Lia, o pior caso foi o Clérigo no Bosque,
92%). Para um Mago nível 20 patrulhando, caçar perto do nível rende mais XP por hora: Cripta ≈ 36 mil,
Bosque ≈ 42 mil, Mina ≈ 45 mil, Ruínas ≈ 59 mil. Os níveis salvos não foram alterados.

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
  layout.ts  geometria isométrica (casa 32×20, tabuleiros n×n) e ordem de desenho (depthOf)
  maps.ts    mapas das regiões, das arenas do Breu e da vila: terreno, objetos, luzes, ambiente, NPCs
  mapdoc.ts  documento editável do mapa: migração, compilação para o motor, validação, aplicação em tempo real
  catalog.ts catálogo central: 10 zonas (níveis 1–100), criaturas, papéis, atributos por nível, elites
  data.ts    classes, aparências, magias, itens, criaturas, regiões, drops, progressão, tática e bestiário
  rules.ts   caminho (BFS, voo), alcance com linha de visão, dano, teia, investida, poções, encontros
  ai.ts      decisões da patrulha, da Lia e de cada tipo de criatura
  hub.ts     contas e heróis, vila, loja, equipamento, salas solo e cooperativa, recompensas, patrulha
server/    http + WebSocket (/ws) + SQLite (node:sqlite)
  db.ts      contas, heróis, fichas, inventário, regiões, reward_claims, campanhas, salas, migração
  world.ts   Editor de Mundo: mapas (rascunho, publicado, versões), assets PNG e API /api/editor (só admin)
client/    Vite + PixiJS (cenas e vila) + HTML/CSS (seleção, painéis)
  src/editor/ Editor de Mundo (carregado só quando um administrador abre)
tools/     gerador dos sprites (rasterizador próprio e codificador PNG), sim.ts, trace.ts
  refs/      recorte das referências e folhas animadas (Python, ver docs/assets-pendentes.md)
art/       referências da fase 5, baked.json e sprite-tuning.json (ajuste fino por sprite)
tests/     node --test
```

- O servidor é a autoridade: cada ação passa pela validação de turno, dono da unidade, alcance, linha de
  visão, mana e caminho. Compra, venda e troca de equipamento são recusadas durante uma batalha ativa.
- Recompensas usam `grantOnce(herói, chave)` em transação. Recarregar ou reconectar não duplica nada.
- Os 495 sprites saem de `npm run sprites`. As seis classes e as criaturas do Breu, do Cemitério, das Minas, do
  Pântano, das Montanhas e do Deserto são recortadas das referências da fase 5 e animadas (`art/baked.json`). Pisos, objetos e efeitos dessas
  seis zonas são desenhados por código (`tools/art-breu.ts`, `tools/art-cemiterio.ts`, `tools/art-cristal.ts`,
  `tools/art-pantano.ts`, `tools/art-inverno.ts`, `tools/art-deserto.ts`), assim
  como o restante:
  vila, regiões antigas, ícones e itens.
- A cena tem camadas de chão, objetos e personagens (ordenados pela linha), efeitos, ambiente (partículas) e
  primeiro plano.
- Pontos, talentos e equipamento passam por um único cálculo usado pela ficha, pela prévia de dano e pelo
  combate. Forjar, contratar e as recompensas do capítulo usam transações.

## Planos registrados (não implementados)

- **Fim de jogo, nível 100+:** grupos de 4 com papéis definidos (frente, dano, controle, suporte), encontros
  que exigem as quatro funções ao mesmo tempo.
- **Chefes de mundo para 12 jogadores:** três grupos de 4 no mesmo tabuleiro grande, cada grupo com uma
  tarefa (alavancas, reforços, chefe), recompensa individual.
- **Expansões:** 100–300, 300–500 e 500–1000, cada uma com regiões, talentos de faixa e uma oficina nova.
- Casa e fazenda continuam como expansões planejadas.

## Limitações conhecidas

- A patrulha só roda enquanto alguém está com o jogo aberto (o servidor pausa sem conexões).
- A prévia offline e o artefato publicado não têm Amigos nem o Desafio da Fundição (precisam do servidor).
- Em telas de baixa densidade a cena prefere escala inteira, mas passa para meio pixel ou escala livre quando a
  inteira perderia mais de 20% da área. Nesses casos algumas linhas de pixel ficam 1 px mais grossas.
- As zonas 1 (Bosque do Breu), 2 (Cemitério dos Esquecidos), 3 (Minas de Cristal), 4 (Pântano da Corrupção), 5
  (Montanhas do Inverno Eterno) e 6 (Deserto dos Reis Perdidos) estão prontas. As zonas 7–10 têm dados previstos
  (nome, níveis, chefe, materiais), mas ainda não têm arte nem arenas.
- No Cemitério, repetir a Capela no nível 14 fica em torno de 73% para Cavaleiro, Arqueiro e Assassino sozinhos,
  e o Cavaleiro com a Lia no Ossário fica em 60%. A simulação usa só arma e botas, sem armadura nem acessório,
  então o número real tende a ser maior; a primeira vez de cada arena é 100% para as seis classes.
- O Morto Erguido usa o mesmo desenho do Morto Inquieto.
- Nas Minas, repetir a Fenda Prismática no nível 25 fica em 63% para o Assassino sozinho (87% com a Lia): a IA dele
  salta pelo Passo Sombrio até a drusa e fica presa pelo ferrão no meio de quatro inimigos. A primeira vez é 100%.
- No Pântano, repetir fica em 73% para o Cavaleiro sozinho na Fossa (nível 38) e em 70% para o Assassino sozinho no
  Mangue (nível 35); com a Lia, 83% e 97%. A primeira vez é 100% para as seis classes, menos o Assassino no Brejo
  quando chega já no nível 34, o topo da faixa da arena (90%; no nível 31, 100%). O Covil da Hidra fica em 100%
  sozinho, com a Lia e em grupos de 2 a 4.
- Nas Montanhas, repetir fica em 67% para o Assassino sozinho no Fortim (nível 45) e na Geleira (nível 48); com a
  Lia, 87% e 83%. A primeira vez de cada arena é 100% para as seis classes, menos o Assassino no Ninho do Wyrm (97%);
  grupos de 2 a 4 vencem o Wyrm em 100%.
- No Deserto, repetir fica em 70% para o Assassino sozinho nas Dunas (níveis 51 e 54) e na Galeria (nível 58) e em
  73% para o Cavaleiro sozinho nas Dunas; com a Lia, 80% e 97–100%. A primeira vez de cada arena é 100% para as seis
  classes, e a Câmara do Faraó fica em 100% sozinho, com a Lia e em grupos de 2 a 4. No Oásis, os inimigos que
  atiram de longe às vezes ficam parados do outro lado do lago esperando o herói contornar; uma IA que contorna o
  lago foi testada, mas deixava zonas já aprovadas mais difíceis (Lago do Geodo, Fenda) e ficou de fora.
- O simulador usava um gerador cuja primeira jogada, com sementes pequenas, saía sempre perto de zero; a primeira
  criatura de cada arena virava a elite alternativa em toda repetição. O gerador foi corrigido (só o do sim; o jogo
  usa `Math.random`) e os números acima já são os novos. Ele revelou duas falhas da IA dos heróis, corrigidas: o
  Cavaleiro provocava quem já estava batendo nele (com a Lia ao lado, ficava só alternando provocar e escudo) e o
  Passo Sombrio podia pousar dentro da área marcada por um chefe.
- A Hidra Podre usa como base um dragão verde de uma cabeça só (o recorte mais próximo nas referências); o nome
  ficou, mas nenhum texto fala em três cabeças. Um desenho próprio de hidra com várias cabeças fica pendente.
