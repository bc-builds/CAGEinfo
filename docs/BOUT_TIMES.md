# Horarios aproximados por combate

Las fichas de eventos próximos, la selección de combates de inicio y Mi esquina muestran una estimación en la zona horaria del navegador, con día y mes. No añade consultas a proveedores.

El feed actual guarda el inicio de la cartelera principal, no horarios oficiales por pelea. Se utiliza como ancla; las preliminares se sitúan aproximadamente dos horas antes y las previas cuatro horas antes. Dentro de cada sección, el orden del feed se invierte para recorrer del primer combate al estelar. En la cartelera estelar se cuentan 10 minutos de presentación y 40 por combate de tres asaltos (50 si es a cinco); en las preliminares, 30 minutos por combate, repartidos dentro del bloque. Un combate de tres asaltos dura de media unos 11 minutos y uno de cinco unos 18 (546 resultados de 2025 y 2026); el resto son entradas, presentaciones, decisiones y pausas, que en la cartelera estelar de UFC 335 fueron de 26 a 30 minutos entre combates. Las cifras se redondean a cinco minutos.

Estas hipótesis pueden diferir del programa oficial de emisión. Cada hora se marca como aproximada y el detalle de la cartelera explica el cálculo. Nunca se interpreta el campo `bout.time` de resultados como hora de inicio.

Durante la velada (desde el primer combate hasta siete horas después de la principal), las franjas de los combates que quedan se mueven según el retraso real (`liveDelay`): si el robot ve el combate en curso, su inicio real es la hora actual menos lo que marca su reloj (asaltos de 5 minutos y descansos de 1); si el siguiente aún no ha empezado, no puede empezar antes de ahora. Los combates anteriores no se mueven.

El servidor guarda, una vez por combate, su inicio real calculado así (tabla `bout_starts` y línea `robot_bout_start` en los registros), para recalibrar estos tiempos con más veladas.

Si faltan la fecha válida o las secciones de los combates, se muestra «Horario por confirmar» en lugar de inferir un orden de una lista parcialmente anunciada. Los eventos finalizados no reciben horarios históricos estimados. Al actualizarse la cartelera, las estimaciones se recalculan con el orden disponible.

Pruebas: `node tests/test-bout-schedule.mjs`.
