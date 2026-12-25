# Editor Geométrico de Cards CSS

Abra **Editor de cards** na barra do Goduix. Também é possível abrir `public/editor-cards-css/index.html` diretamente: o editor funciona offline, sem build, bibliotecas ou servidor. O projeto atual fica em memória enquanto a aba está aberta.

- O canvas ocupa toda a janela. Barra e inspetor flutuam sobre a área de desenho. O inspetor começa recolhido no celular; use **Inspetor** ou toque num vértice para abrir.
- Clique ou toque no card ou nos vértices para selecionar. Clique no fundo para desmarcar. Arraste para mover; as guias alinham bordas e centros. No teclado, Enter seleciona o card em foco, as setas o movem, Shift acelera e Esc desmarca.
- Os controles usam passos de 0,01. Os raios e entalhes são limitados pelo espaço efetivo do contorno para evitar cruzamentos. Se a erosão consumir toda a área útil, a borda interna desaparece em vez de atravessar a externa.
- O seletor **CSS nativo** gera uma classe por card usando propriedades diretas: `border-radius`, `corner-shape`, `border-shape: shape(...)` apenas se houver contorno personalizado, e borda nativa. **Clip-path** gera um único `polygon(...)` por card. O cabeçalho do arquivo diz quais classes usar.
- O SVG e a erosão SDF continuam no canvas; não são serializados no CSS. Bordas com dash/gap customizado, gradiente de traço e contorno interno complexo ficam aproximadas na exportação compacta. Em Clip-path, recortar uma área não cria uma borda na linha do corte. Nenhum modo exporta SVG, pseudo-elementos de desenho ou listas de segmentos de traços. Ambos permitem exportar o card ativo ou a cena inteira.

Verificação automatizada: `node --test tests/geometric-cards.test.mjs`. A navegação integrada é verificada pelo build normal do Goduix.
