# Contexto para agentes

Responde en español. Este repo es una **plantilla**: instala OpenSpec y comandos propios en otros proyectos. No es una aplicación.

## Equipo y objetivo
- 3 desarrolladores, Linux y Windows. Proyectos nuevos y existentes en Node.js, TypeScript y MariaDB.
- Agentes: Claude Code y OpenCode 2.6 o superior. La plantilla debe ser agnóstica al agente.
- Objetivo: no configurar SDD a mano en cada proyecto y decidir el modelo de cada comando desde un fichero.

## Decisiones tomadas
- **OpenSpec** como herramienta SDD (ligera, válida para código existente). Spec Kit, Superpowers y BMAD quedaron descartados de inicio.
- Comandos propios `os-*` que **llaman** a las skills `openspec-*`. No copiar ni editar las skills generadas: se pierden al actualizar.
- Modelo alto = Opus, medio = Sonnet, bajo = Haiku (solo archive; ver la comparación en el estado de las pruebas).
- Contexto: explore y propose comparten sesión (son conversación). apply y verify van limpios en un subagente. archive va en la sesión actual porque pide confirmaciones.
- Limpiar contexto en lugar de compactar: el plan y el avance están en ficheros.
- Dos pausas humanas obligatorias: revisar la propuesta y leer el informe de verify.
- Sin orquestador de terceros (no encontramos ninguno maduro). Encadenar apply y verify es una mejora opcional.

## Estructura
- `sdd.config.yaml`: modelos, niveles, modelo y subagente por fase, versión de OpenSpec (`latest` por defecto, sin comprobación).
- `templates/os-<fase>.md`: texto común de cada comando.
- `templates/base/`: ficheros para carpetas nuevas. `templates/node/`: esqueleto de `--stack node`. `gitignore` y `github` van sin punto; el instalador se lo añade.
- `templates/global/os-init.md`: comando global `/os-init`, que ejecuta `sdd init .`.
- `bin/sdd.mjs`: `init`, `sync` y `setup`.
- `test/sdd.test.mjs`: prueba de instalación (`npm test`, requiere `openspec` en el PATH).

## Cómo funciona el instalador
- Los agentes no leen modelos de un fichero externo: se **generan** los comandos con el modelo dentro.
- `phases.<fase>.model` es un nivel o un modelo por agente; `subagent: true|false` sustituye a `context: clean|current`, que se sigue admitiendo.
- Claude Code: `.claude/commands/os-*.md` (`model`, `context: fork`, `background: false`, `allowed-tools`). Se usan comandos y no skills para que OpenCode no los duplique.
- OpenCode: `.opencode/commands/os-*.md` (`model`, `subagent`).
- OpenSpec guarda el perfil como ajuste global: el instalador usa un `XDG_CONFIG_HOME` temporal.
- `--scope project`: sin ello las skills van a `~/.agents/skills`. Quedan en `.agents/skills`; en Linux se enlazan desde `.claude/skills` y en Windows se copian. Si git en Windows rompe un enlace, `sync` lo cambia por una copia.
- Windows: `openspec` y `opencode` se ejecutan con `cross-spawn` (son `.cmd`), las plantillas se leen normalizando CRLF y la CI prueba en Linux y Windows.
- El modelo `high` se fija como modelo por defecto del proyecto (`.claude/settings.json`, `opencode.json`).
- `background: false`: por defecto el subagente corre en segundo plano y se podría lanzar verify antes de acabar apply.
- `/os-init` debe existir antes que el proyecto: `sdd setup` lo genera en `~/.claude/commands` y `~/.config/opencode/commands`, con la ruta de la plantilla dentro. Claude Code no vigila `.claude/commands/`: tras iniciar hay que reabrirlo.
- Permisos: `allowed-tools` cubre el turno del comando; `.claude/settings.json` cubre el resto de la conversación, una vez aceptada la confianza en la carpeta.
- Con `language`, OpenSpec crea su propio `context`: en la primera instalación se amplía con `projectContext`.
- OpenCode usa otro modelo sin avisar si el configurado no existe: el instalador lo comprueba con `opencode models`.
- Solo sobrescribe o borra ficheros con la marca "generado por sdd-template".

## Estado de las pruebas (27-12-2026)
Claude Code 2.1.358 y OpenSpec 2.4.2 con **modelos reales**, un cambio pequeño en un proyecto nuevo (`--stack node`), todo en una sesión con `claude -p`:
- propose usó Opus y archive cambió a Sonnet en la misma sesión (archive también cambió con el modo auto).
- apply (Sonnet) y verify (Opus) corrieron en subagentes que cargaron su skill y no recibieron el historial.
- archive sincronizó las specs; el `mv` final requiere aprobación, que `-p` no puede dar.
- No probar bajo `~/.claude/`: Claude Code protege la escritura en esa ruta.

Haiku 5.5 y Sonnet 5.6 en archive, 5 ejecuciones cada uno con `claude -p` en sesión nueva, sobre un cambio que añade, modifica, renombra y elimina requisitos:
- Los dos dejaron en 3 de 3 los mismos requisitos que la orden `openspec archive`, y pararon en 2 de 2 al quedar una tarea sin terminar.
- Coste medio al archivar: 0,013 $ con Haiku y 0,23 $ con Sonnet. Sonnet avisó además de que no había código que respaldara las tareas.

OpenSpec 2.5.0 (29-12-2026): solo `npm test`; el ciclo con modelos no se ha repetido con sus skills, reescritas y más cortas.

OpenCode 2.6.7 con un servidor de modelos **simulado**: carga los cinco comandos; propose corre en la sesión; apply y verify en sesión hija con su modelo. `opencode run "/os-..."` no expande el comando.

## Pendiente
- [ ] Probar el ciclo en una sesión interactiva de Claude Code, con sus confirmaciones.
- [ ] Probar un cambio completo en OpenCode con modelos reales.
- [ ] Probar en un proyecto existente real.
- [ ] Elegir herramienta de migraciones y linter para `--stack node`.
- [ ] Valorar un comando que encadene apply y verify.

## Reglas al modificar
- Tras cambiar el instalador o las plantillas, ejecutar `npm test`.
- Consultar la documentación actual de OpenSpec, Claude Code y OpenCode antes de cambiar formatos: cambian a menudo.
