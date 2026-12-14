# Tema de interface opcional

O pedido da fase 5 cita o "RPG UI Pack" (Franuka) como referência visual. Ele é um pacote pago e **não** está
neste repositório. Se você tiver a licença, coloque aqui as peças exportadas e um `tema.json`:

```json
{ "nome": "franuka", "painel": { "arquivo": "painel.png", "corte": 6, "borda": 6 },
  "botao": { "arquivo": "botao.png", "corte": 4, "borda": 4 }, "escala": 3 }
```

Na inicialização o jogo procura `assets/ui/tema/tema.json`; se existir, aplica as molduras com `border-image`
em painéis, janelas e botões (classe `tema-imagem` no `<body>`). Sem o arquivo, fica o tema desenhado em CSS.
Antes de publicar, confira se a licença permite redistribuir: se não permitir, mantenha a pasta fora do git.
