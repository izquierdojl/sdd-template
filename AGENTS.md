# Contexto para agentes

Responde en español. Este repo es una **plantilla**: instala OpenSpec y comandos propios en otros proyectos. No es una aplicación.

## Equipo y objetivo
- 3 desarrolladores, Linux. Proyectos nuevos y existentes en Node.js, TypeScript y MariaDB.
- Agentes: Claude Code y OpenCode 2.6 o superior. La plantilla debe ser agnóstica al agente.
- Objetivo: no configurar SDD a mano en cada proyecto y decidir el modelo de cada comando desde un fichero.

## Decisiones tomadas
- **OpenSpec** como herramienta SDD (ligera, válida para código existente). Spec Kit, Superpowers y BMAD quedaron descartados de inicio.
- Comandos propios `os-*` que **llaman** a las skills `openspec-*`. No copiar ni editar las skills generadas: se pierden al actualizar.
- Modelo alto = Opus, medio = Sonnet.
- Contexto: explore y propose comparten sesión (son conversación). apply y verify van limpios en un subagente. archive va en la sesión actual porque pide confirmaciones.
- Limpiar contexto en lugar de compactar: el plan y el avance están en ficheros.
- Dos pausas humanas obligatorias: revisar la propuesta y leer el informe de verify.
- Sin orquestador de terceros (no encontramos ninguno maduro). Encadenar apply y verify es una mejora opcional.

## Estructura
- `sdd.config.yaml`: modelos, niveles, contexto por fase, versión de OpenSpec.
- `templates/os-<fase>.md`: texto común de cada comando.
- `bin/sdd.mjs`: `init` y `sync`.
- `test/sdd.test.mjs`: prueba de instalación (`npm test`, requiere `openspec` en el PATH).

## Cómo funciona el instalador
- Los agentes no leen modelos de un fichero externo: se **generan** los comandos con el modelo dentro.
- Claude Code: `.claude/commands/os-*.md` (`model`, `context: fork`). Se usan comandos y no skills para que OpenCode no los duplique.
- OpenCode: `.opencode/commands/os-*.md` (`model`, `subagent`).
- OpenSpec guarda el perfil como ajuste global: el instalador usa un `XDG_CONFIG_HOME` temporal.
- `--scope project`: sin ello las skills van a `~/.agents/skills`. Quedan en `.agents/skills`, enlazadas desde `.claude/skills`.
- El modelo `high` se fija como modelo por defecto del proyecto (`.claude/settings.json`, `opencode.json`).
- Solo sobrescribe o borra ficheros con la marca "generado por sdd-template".

## Estado de las pruebas (27-12-2026)
Con OpenSpec 2.4.2, Claude Code 2.1.358, OpenCode 2.6.7 y un **servidor de modelos simulado**:
- Claude Code: propose, apply y verify usan el modelo configurado; verify no recibe el historial de la sesión; propose sí.
- OpenCode: carga los cinco comandos; propose corre en la sesión; apply y verify en sesión hija con su modelo.

## Pendiente
- [ ] Probar un cambio real completo con modelos reales (que los subagentes cargan y siguen las skills, y qué permisos piden).
- [ ] Confirmar los identificadores de OpenCode con `opencode models`.
- [ ] Probar en un proyecto existente.
- [ ] Añadir CI de ejemplo: typecheck, lint, tests y `openspec validate --all --strict`.
- [ ] Valorar un comando que encadene apply y verify.

## Reglas al modificar
- Tras cambiar el instalador o las plantillas, ejecutar `npm test`.
- Consultar la documentación actual de OpenSpec, Claude Code y OpenCode antes de cambiar formatos: cambian a menudo.
