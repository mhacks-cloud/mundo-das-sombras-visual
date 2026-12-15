# Assets: o que está pronto, o que é provisório e o que falta

Este arquivo lista o estado de cada asset da fase 5. Não há assets pagos nem de licença desconhecida no
projeto. O pacote `Ruined Village Buildings – Pixel Art Assets.7z` encontrado em Downloads não foi usado
porque a licença não está clara. Os arquivos do Franuka (interface) não estavam na máquina, então a interface
continua com CSS próprio, inspirado só na organização.

## Origem da arte

| O quê | De onde vem | Estado |
| --- | --- | --- |
| Seis classes (sprite, três aparências, retrato) | Recorte das 8 imagens de referência enviadas para a fase 5 (`art/references/`), por `tools/refs/process_refs.py` | Pronto como base. Confirmar os direitos das imagens de referência antes de publicar o jogo fora do repositório privado. |
| Animações das classes e das criaturas (idle, walk, atk, cast, hurt, down) | `tools/refs/bake_anims.py` deforma a pose única de cada referência (respiração, passo, avanço, recuo, queda) → `art/baked.json` | **Provisório.** É deformação de uma pose, não quadros desenhados. Faltam quadros feitos à mão para andar, atacar, conjurar, sofrer dano e morrer. |
| 14 criaturas do Bosque do Breu | Recorte de `monstros-a.webp` / `monstros-b.webp` (índices em `tools/refs/monsters.json`) | Pronto como base. Mesma ressalva das animações. |
| 13 desenhos do Cemitério dos Esquecidos (10 criaturas, 2 elites, chefe) | Mesmo recorte das referências (`tools/refs/monsters.json`) | Pronto como base. Mesma ressalva das animações. O Morto Erguido (invocado) reaproveita o desenho do Morto Inquieto: falta uma variante própria (meio apodrecida). |
| Piso de grama morta, lajotas, vala de ossos, muro com grade, árvores mortas, lápides baixas e altas, covas abertas, velas, estátua de anjo, bancos, mausoléu, altar, galhos e grade no primeiro plano, ícones dos materiais e equipamentos do Cemitério | Desenhados por código em `tools/art-cemiterio.ts` | Pronto e coerente com o Breu (mesma geometria, paleta fria com velas âmbar e almas verde-água). As bordas do tabuleiro reaproveitam a pedra das Ruínas, esfriada. |
| 14 desenhos das Minas de Cristal (10 criaturas, 2 elites, a Gosma de Quartzo invocada e o Colosso) | Mesmo recorte das referências (`tools/refs/monsters.json`) | Pronto como base, cada um com desenho próprio (nenhum reaproveitado). Mesma ressalva das animações. |
| Piso de rocha com veios, fenda (com borda clara e brilho do fundo), lago subterrâneo animado, parede da caverna com escoras e veios, cristais altos e baixos, escoras, rochas de minério, vagonetes, lampiões, geodo gigante, estalactites e lascas no primeiro plano, ícones dos materiais e equipamentos das Minas | Desenhados por código em `tools/art-cristal.ts` | Pronto e coerente com as zonas anteriores (mesma geometria; rocha fria, cristais ciano e lilás, lampiões âmbar). O trilho reaproveita o da antiga Mina das Cinzas; as tábuas reaproveitam as do Breu; as bordas do tabuleiro reaproveitam a pedra das Ruínas, escurecida. O geodo fica quase todo atrás do Colosso no começo da luta. |
| 14 desenhos do Pântano da Corrupção (10 criaturas, 2 elites, a Bolha de Lodo invocada e a Hidra) | Mesmo recorte das referências (`tools/refs/monsters.json`) | Pronto como base, cada um com desenho próprio (o teste do Pântano garante que nenhum recorte se repete). Mesma ressalva das animações. **A Hidra Podre é um dragão verde de uma cabeça**, o recorte mais próximo disponível: falta um desenho de hidra com várias cabeças. O Duende do Lodo e a Mandrágora vinham de recortes quase iguais; o duende passou para outro recorte. |
| Piso de lama com musgo, água parada animada (azul-esverdeada, para não se confundir com o chão oliva), poça tóxica que borbulha, parede de mangue, árvores mortas, totens de caveira, rochas com musgo, juncos, cogumelos, troncos caídos, cabana sobre palafitas, musgo pendurado e juncos no primeiro plano, ícones dos materiais e equipamentos do Pântano | Desenhados por código em `tools/art-pantano.ts` | Pronto e coerente com as zonas anteriores (mesma geometria; lama oliva, água verde-azulada, brilhos limão e roxo, lampião âmbar na cabana). As pranchas reaproveitam as do Breu; as bordas do tabuleiro reaproveitam a laje do Bosque, escurecida. |
| 14 desenhos das Montanhas do Inverno Eterno (10 criaturas, 2 elites, o Gelo Vivo invocado e o Wyrm) | Mesmo recorte das referências (`tools/refs/monsters.json`) | Pronto como base, cada um com desenho próprio (o teste do Inverno garante que nenhum recorte se repete). Mesma ressalva das animações. O Wyrm de Gelo é o dragão branco-azulado das referências, que já combina com o nome. |
| Piso de neve pisada (azulada, nunca branco puro, para os personagens se destacarem), fenda da geleira com borda de gelo, fundo de picos nevados com pinheiros e aurora, pinheiros carregados de neve, pilares de gelo, rochas e montes de neve, colunas quebradas do fortim, braseiros acesos, portão em ruínas do ninho, pingentes de gelo e neve no primeiro plano, ícones dos materiais e equipamentos das Montanhas | Desenhados por código em `tools/art-inverno.ts` | Pronto e coerente com as zonas anteriores (mesma geometria; neve azul-acinzentada, gelo ciano, pinheiro verde-escuro, fogo laranja nos braseiros). As pontes reaproveitam as tábuas do Breu; as bordas do tabuleiro reaproveitam a pedra das Ruínas, esfriada. O portão do Ninho fica quase todo atrás do Wyrm no começo da luta. |
| 14 desenhos do Deserto dos Reis Perdidos (10 criaturas, 2 elites, a Areia Viva invocada e o Faraó) | Mesmo recorte das referências (`tools/refs/monsters.json`) | Pronto como base, cada um com desenho próprio (o teste do Deserto garante que nenhum recorte se repete). Mesma ressalva das animações. O Faraó Sem Nome é o rei-lich de chamas roxas das referências; combina com o trono, mas não tem traje egípcio. |
| Piso de areia com marcas de vento (ocre escuro, para os personagens se destacarem), lajes de arenito acinzentado das tumbas, lago do oásis e areia movediça âmbar animados, laje de pedra para atravessá-los, fundo de dunas e pirâmides ao entardecer (fora) e paredes com hieróglifos e nichos (dentro), obeliscos de ponta dourada, palmeiras, estátuas de chacal, rochas de arenito, dunas baixas, sarcófagos, jarros, trono do Faraó com braseiros roxos, tecidos rasgados e dunas no primeiro plano, ícones dos materiais e equipamentos do Deserto | Desenhados por código em `tools/art-deserto.ts` | Pronto e coerente com as zonas anteriores (mesma geometria; ouro só nos detalhes, roxo só no Faraó). As bordas do tabuleiro reaproveitam a pedra das Ruínas, aquecida. Os braseiros do trono ainda não são animados. |
| Pisos, lama animada, pranchas, árvores, tocos, pedras, cogumelos, espinhos, ruínas, árvore-coração, folhas, copas, samambaias, ícones dos materiais e equipamentos do Breu | Desenhados por código em `tools/art-breu.ts` | Pronto e coerente com a paleta das referências. Um tileset desenhado à mão melhoraria o acabamento. |
| Vila, regiões antigas (Cripta, Clareira das Teias, Mina, Ruínas, Fundição), ícones e itens antigos | Desenhados por código (`tools/art-*.ts`) | Pronto, mas no estilo das fases anteriores (mais simples que o Breu). |
| Efeitos de magia e de ambiente (vaga-lumes, esporos, folhas, raios de luz, vinheta; no Cemitério, névoa rasteira, almas e luar; nas Minas, cristais cintilando, poeira caindo e brilho azul; no Pântano, gás verde, esporos, moscas e o clarão verde da Golfada; nas Montanhas, neve caindo com vento, névoa branca, brasas no fortim, brilho de aurora e o clarão gelado da Nevasca; no Deserto, areia soprada de lado, poeira quente, sol baixo, poeira dourada nas tumbas, brasas roxas na Câmara, o clarão dourado do Julgamento Solar e o fio de vida que volta ao Faraó) | Código: sprites em `tools/` e partículas na cena | Pronto. A opção "efeitos reduzidos" tira os raios e corta as partículas. |

## Faltando

1. **Quadros de animação desenhados**: classes e criaturas do Breu, no mínimo 4 quadros de andar e 3 de ataque ou
   conjuração por personagem. O manifesto já aceita mais quadros por animação.
2. **Áudio**: a categoria `audio` do manifesto está vazia. Faltam trilha da vila, do Breu e do chefe, e sons de
   golpe, magia, passos e interface.
3. **Zonas 6–10** (Deserto dos Reis Perdidos até o Abismo da Eternidade): para cada uma, tileset, objetos, 10
   criaturas, elites, chefe, materiais e equipamentos. Os dados previstos estão em `shared/catalog.ts` (`ready: false`).
4. **Interface**: molduras e ícones de interface em pixel art. Se os arquivos licenciados do Franuka forem
   colocados no projeto, eles podem substituir as bordas em CSS.
5. **Retratos dedicados**: hoje o retrato é um recorte do sprite; um retrato pintado por classe ficaria melhor.

## Como trocar um asset

1. Coloque o PNG novo em `client/public/assets/<categoria>/` com o mesmo nome. Se for gerado, ajuste a fonte em
   `tools/` e rode `npm run sprites`.
2. Abra `/sprites.html` no modo dev (`npm run dev`) e ajuste âncora, escala, sombra, altura e caixa de toque.
   O botão "Copiar JSON" gera o trecho para `art/sprite-tuning.json`.
3. Rode `npm test`. O teste do manifesto falha se algum sprite apontar para uma imagem que não existe, ou se
   alguma criatura, item ou magia ficar sem arte.
