# Modelos matemáticos y causales de Project Feasibility

Un documento por familia de negocio. Cada uno explica, paso por paso y en el orden del código, qué calcula TECBooks con el Excel de esa familia, desde la lectura de las hojas hasta la decisión Aceptar / Rechazar. Cada familia viene en 4 formatos:

- **`.pdf`**: la forma más cómoda de leerlo o compartirlo. Tiene un índice lateral, cada paso en su tarjeta y las fórmulas ya dibujadas.
- **`.html`**: el mismo contenido, más el grafo causal interactivo. Al hacer clic en un nodo se ven su fórmula, de qué depende y a qué alimenta, y los botones recorren el cálculo paso a paso. Las fórmulas se dibujan con KaTeX; sin internet se ven como texto LaTeX.
- **`.md`**: Markdown con índice, mapa rápido, diagramas Mermaid y ecuaciones `$$…$$`. GitHub y VS Code lo muestran tal cual.
- **`.tex`**: fuente LaTeX del documento formal. Cada paso va en una caja de color, y el grafo causal en TikZ en una página horizontal. Se compila con `pdflatex` o `xelatex`, en dos pasadas.

| Familia | Modelo (código) | Motor | Documentos |
|---|---|---|---|
| Real Estate (Rent, Sale, Hospitality) | `RealEstateModel` | Standard 1.0 | [pdf](real-estate/modelo_real_estate.pdf) · [html](real-estate/modelo_real_estate.html) · [md](real-estate/modelo_real_estate.md) · [tex](real-estate/modelo_real_estate.tex) |
| Human Capital | `EducationModel` | Standard 1.0 | [pdf](human-capital/modelo_human_capital.pdf) · [html](human-capital/modelo_human_capital.html) · [md](human-capital/modelo_human_capital.md) · [tex](human-capital/modelo_human_capital.tex) |
| Agribusiness | `AgribusinessModel` | Standard 1.0 | [pdf](agribusiness/modelo_agribusiness.pdf) · [html](agribusiness/modelo_agribusiness.html) · [md](agribusiness/modelo_agribusiness.md) · [tex](agribusiness/modelo_agribusiness.tex) |
| Manufacturing | `ManufacturingModel` | Novus | [pdf](manufacturing/modelo_manufacturing.pdf) · [html](manufacturing/modelo_manufacturing.html) · [md](manufacturing/modelo_manufacturing.md) · [tex](manufacturing/modelo_manufacturing.tex) |
| Transformative Processes | `TransformativeModel` (hereda de Manufacturing) | Standard sobre Novus | [pdf](transformative/modelo_transformative.pdf) · [html](transformative/modelo_transformative.html) · [md](transformative/modelo_transformative.md) · [tex](transformative/modelo_transformative.tex) |

Energy no está documentado: todavía no tiene modelo.

## Cómo se mantienen

- Las 5 familias se generan, cada una desde un solo archivo de datos: `<familia>/modelo.data.mjs`. Ese archivo tiene los pasos, las ecuaciones, los nodos y aristas del grafo y el ejemplo resuelto. No edites a mano los archivos generados. Para cambiar un documento, edita su archivo de datos y corre:

  ```sh
  node docs/modelos/_generador/build.mjs                    # todas las familias (tex, md, html)
  node docs/modelos/_generador/build.mjs agribusiness       # una familia
  node docs/modelos/_generador/build.mjs --pdf              # además imprime el .pdf
  ```

  `--pdf` usa Chrome o Edge sin interfaz; si no lo encuentra, define la variable `CHROME` con la ruta del navegador. Necesita internet, porque KaTeX y Mermaid se cargan del CDN.
- El generador revisa que el grafo no tenga ciclos y que cada nodo apunte a un paso existente.
- Si cambia una fórmula en el código, actualiza su documento en el mismo cambio. Los números de los ejemplos resueltos salen de los fixtures de `src/test-fixtures/`.
