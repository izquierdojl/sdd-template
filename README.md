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
opencode models # comprobad los identificadores de sdd.config.yaml
```
Sin `npm link`: `node ~/soft/sdd-template/bin/sdd.mjs init <proyecto>`.

## En cada proyecto
```bash
sdd init /ruta/al/proyecto
```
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
| 7 | `/os-archive cambio` | medio | sesión actual |

## Cambiar modelos o fases
Editad `sdd.config.yaml` **del proyecto** y ejecutad `sdd sync`. El fichero de la plantilla solo se usa como valor inicial en proyectos nuevos.

Para actualizar OpenSpec usad también `sdd sync`, **no `openspec update`**: este último usa vuestro perfil global y puede dejar el proyecto sin `verify`.
