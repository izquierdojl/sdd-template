# sdd-template

Instala OpenSpec y los comandos `os-*` en un proyecto, para Claude Code y OpenCode, con los modelos definidos en un solo fichero.

## Requisitos
- Linux, Node 22.20.0 o superior, git
- `npm install -g @fission-ai/openspec@2.4.2`
- Claude Code y/o OpenCode 2.x

## Preparación (una vez)
```bash
cd ~/soft/sdd-template
npm install
npm link        # deja disponible el comando "sdd"
sdd setup       # instala el comando global /os-init
opencode models # comprobad los identificadores de sdd.config.yaml
```
Sin `npm link`: `node ~/soft/sdd-template/bin/sdd.mjs setup` (o `init <proyecto>`). Si movéis la carpeta de la plantilla, repetid `setup`.

## Iniciar desde el agente
```bash
mkdir mi-app && cd mi-app && claude
```
Ejecutad `/os-init` (admite las opciones `--tools` y `--stack` de abajo). Al terminar, cerrad y volved a abrir el agente para cargar los comandos, el modelo y los permisos. Sirve también en proyectos existentes. Hace lo mismo que `sdd init .`, que a su vez usa `openspec init`.

## Proyecto nuevo desde la terminal
```bash
sdd init ~/soft/mi-app --tools claude --stack node
cd ~/soft/mi-app && npm install && npm test
```
Crea la carpeta, ejecuta `git init` y añade `.gitignore`, `AGENTS.md`, `CLAUDE.md`, OpenSpec y los comandos.
- `--stack node` añade un esqueleto Node.js + TypeScript + MariaDB con tests y CI. No incluye herramienta de migraciones ni linter.
- `--tools claude` limita los agentes. Sin la opción se usan los de `sdd.config.yaml`.

Abrid `claude` en la carpeta y aceptad el diálogo de confianza: hasta entonces no se aplican los permisos de `.claude/settings.json`.

## Proyecto existente
```bash
sdd init /ruta/al/proyecto
```
No sobrescribe vuestros ficheros. En `.claude/settings.json` y `opencode.json` fija `model`, y en el primero añade los permisos de OpenSpec.

Haced commit de `openspec/`, `.agents/`, `.claude/`, `.opencode/`, `opencode.json` y `sdd.config.yaml`.

## Flujo
| Paso | Comando | Modelo | Contexto |
|---|---|---|---|
| 1 | `/os-explore idea` | alto | sesión actual |
| 2 | `/os-propose descripción` | alto | la misma sesión |
| 3 | Revisar la propuesta (persona) | | |
| 4 | `/os-apply cambio` | medio | limpio |
| 5 | `/os-verify cambio` | alto | limpio |
| 6 | Leer el informe (persona) | | |
| 7 | `/os-archive cambio` | bajo | sesión actual |

Tras archivar, revisad el diff de `openspec/specs/` antes del commit.

Cada comando cambia solo al modelo de su fase; no hace falta usar `/model`. En las fases limpias, Claude Code lanza un subagente que no ve la conversación y espera a que termine. En las de sesión actual el cambio dura ese turno: si respondéis después, continúa el modelo de la sesión.

## Permisos de Claude Code
Se permiten las skills `openspec-*` y la orden `openspec`. Para no confirmar otras órdenes, como los tests, añadidlas a `claudeAllow` en `sdd.config.yaml`. Quitar una regla de ahí no la borra de `.claude/settings.json`.

## Cambiar modelos o fases
Editad `sdd.config.yaml` **del proyecto** y ejecutad `sdd sync`. El fichero de la plantilla solo se usa como valor inicial en proyectos nuevos.

Para actualizar OpenSpec usad también `sdd sync`, **no `openspec update`**: este último usa vuestro perfil global y puede dejar el proyecto sin `verify`.
