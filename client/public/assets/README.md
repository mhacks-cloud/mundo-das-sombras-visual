# Recursos do jogo

Tudo o que a cena desenha está listado em `manifest.json` (gerado por `npm run sprites`).
Cada entrada diz o arquivo, o tamanho do quadro, a grade (`cols`), a escala no mundo, a âncora (pé),
a direção natural (`facing`), as animações (`anims` → índices de quadro), a sombra, a caixa de toque,
a altura (barra de vida) e os pontos de efeito (`points`: mão, cabeça, peito).
Trocar um PNG não mexe em regras de combate: o jogo só conhece o nome do sprite.

| pasta | o que tem |
| --- | --- |
| characters | heróis jogáveis e NPCs (folhas animadas) |
| monsters | criaturas comuns e de elite |
| bosses | chefes |
| tilesets | pisos e paredes isométricos (32×20) |
| environment | objetos de cenário (árvores, pedras, ruínas, móveis) |
| effects | efeitos independentes do sprite (projéteis, brilhos, auras) |
| animations | reservada para folhas de animação desenhadas à mão (ver docs/assets-pendentes.md) |
| icons | ícones de habilidades |
| equipment | ícones de itens e equipamentos |
| portraits | retratos 64×64 |
| ui | peças de interface (anéis de time, marcadores; tema de UI opcional em `ui/tema/`) |
| audio | reservada para sons (ainda sem arquivos) |

Para ajustar escala, âncora, sombra e toque: `npm run dev` e abra `/sprites.html`.
Os sprites marcados `temporary: true` usam animação provisória (deformação do recorte da referência);
a lista do que falta desenhar está em `docs/assets-pendentes.md`.
