# S3-28 — Hardening y cierre final

## Verificaciones ejecutadas en la rama Mollo

- API: 17 suites, 45 pruebas aprobadas.
- Web: 3 archivos de prueba, 14 pruebas aprobadas después de completar los mocks de rutas que faltaban.
- Compilación API + Web: correcta.
- `npm run security:scan`: sin secretos encontrados en los archivos revisados.
- `npm audit --omit=dev`: reportó 21 vulnerabilidades de dependencias: 3 moderadas, 17 altas y 1 crítica.

## Pendientes antes del cierre QA

- `npm audit fix` no cambió el lockfile porque las versiones del proyecto están fijadas exactamente. La corrección propuesta por npm requiere subir dependencias fuera de esas versiones; algunas requieren migraciones mayores. No se aplicó `--force`.
- Falta acordar y probar la actualización de dependencias, volver a compilar y ejecutar todas las suites después de esa actualización.
- La compilación confirma que los estilos responsive se empaquetan, pero todavía falta inspección visual en tamaños móviles y tablet.
- Las suites de esta entrega cubren el estado de la rama Mollo, no una integración final de las cuatro ramas.

Por estos pendientes, este commit registra el hardening y sus resultados, pero no declara cerrado el sprint ni aprobada la aceptación QA final.
