# Editor Geométrico de Cards CSS

Abra **Editor de cards** na barra do Goduix. Também é possível abrir `public/editor-cards-css/index.html` diretamente: o editor funciona offline, sem build, bibliotecas ou servidor. O projeto atual fica em memória enquanto a aba está aberta.

- Clique ou toque no card ou nos vértices para selecionar. Clique no fundo para desmarcar. Arraste para mover; as guias alinham bordas e centros. No teclado, Enter seleciona o card em foco, as setas o movem, Shift acelera e Esc desmarca.
- Os controles usam passos de 0,01. Os raios e entalhes são limitados pelo espaço efetivo do contorno para evitar cruzamentos. Se a erosão consumir toda a área útil, a borda interna desaparece em vez de atravessar a externa.
- O seletor **CSS nativo** usa `border-radius`, `corner-shape` e `border-shape: shape(...)`, com fallback de recorte. **Clip-path** desenha sem depender dessas propriedades novas. Gradientes, traços e borda SDF complexa usam camadas CSS, não SVG nem imagens embutidas. Cada export inclui no comentário inicial a estrutura HTML para colar.
- O canvas usa SVG apenas internamente para renderizar a edição. O CSS exportado não depende do editor ou de JavaScript. Ambos os formatos permitem escolher o card ativo ou a cena inteira.

Verificação automatizada: `node --test tests/geometric-cards.test.mjs`. A navegação integrada é verificada pelo build normal do Goduix.
