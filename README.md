# sdd-template

Prepara proyectos para trabajar con especificaciones (SDD): instala OpenSpec y los comandos `/os-*` para Claude Code y OpenCode. Cada fase usa su propio modelo, y las de implementar y verificar trabajan con contexto limpio.

## Preparar el equipo (una vez)
Requisitos: Linux o Windows, git, Node 22.20.0 o superior, y Claude Code u OpenCode 2.6 o superior.

```bash
npm install -g @fission-ai/openspec@latest
git clone https://github.com/izquierdojl/sdd-template.git ~/soft/sdd-template
cd ~/soft/sdd-template
npm install
node bin/sdd.mjs setup    # instala el comando global /os-init
```

- En Windows usad PowerShell y clonad en `$HOME\soft\sdd-template`. Los comandos `node ...` son los mismos; para preparar la carpeta de un proyecto: `mkdir $HOME\soft\mi-app; cd $HOME\soft\mi-app`.
- Si movéis la carpeta de la plantilla, repetid `setup`: el comando guarda su ruta.
- Con OpenCode, comprobad con `opencode models` que existen los modelos de `sdd.config.yaml`. Si falta alguno, OpenCode usa otro sin avisar.
- Opcional: `npm link` permite escribir `sdd` en lugar de `node ~/soft/sdd-template/bin/sdd.mjs`. Requiere que la carpeta `bin` de `npm prefix -g` esté en el PATH.

## Iniciar un proyecto
Sirve para carpetas nuevas y para proyectos existentes. En uno existente, haced commit antes para poder revisar el diff.

```bash
mkdir -p ~/soft/mi-app && cd ~/soft/mi-app
claude
```

1. Aceptad el diálogo de confianza; sin él no se aplican los permisos del proyecto.
2. Ejecutad `/os-init --tools claude`. Sin `--tools` se prepara también OpenCode.
3. **Cerrad Claude y volved a abrirlo en la misma carpeta**, para cargar los comandos, el modelo y los permisos.
4. Completad el objetivo del proyecto en `AGENTS.md` y revisad `context` en `openspec/config.yaml`. Por defecto indica Node.js, TypeScript y MariaDB: cambiadlo si no es vuestro caso.
5. Haced commit de todo lo generado.

Desde la terminal se hace lo mismo con `node ~/soft/sdd-template/bin/sdd.mjs init <carpeta> --tools claude`, que crea la carpeta si no existe.

| Opción | Efecto |
|---|---|
| `--tools claude` | Limita los agentes: `claude`, `opencode` o `claude,opencode` |
| `--stack node` | Añade un esqueleto Node.js + TypeScript + MariaDB con tests y CI. Solo en carpetas nuevas |

`init` no sobrescribe vuestros ficheros. En `.claude/settings.json` y `opencode.json` fija `model`, y en el primero añade los permisos de OpenSpec. `AGENTS.md`, `CLAUDE.md` y `.gitignore` solo se crean en carpetas nuevas.

## Trabajar en un cambio
| Paso | Comando | Modelo | Contexto |
|---|---|---|---|
| 1 | `/os-explore idea o problema` | Opus | sesión actual |
| 2 | `/os-propose descripción` | Opus | la misma sesión |
| 3 | **Revisar la propuesta** (persona) | | |
| 4 | `/os-apply nombre-del-cambio` | Sonnet | limpio |
| 5 | `/os-verify nombre-del-cambio` | Opus | limpio |
| 6 | **Leer el informe** (persona) | | |
| 7 | `/os-archive nombre-del-cambio` | Haiku | sesión actual |

1. **Explorar.** Explicad la idea y responded a las preguntas. Se puede omitir si el cambio está muy claro.
2. **Proponer.** Crea `proposal.md`, las specs, `design.md` y `tasks.md` en `openspec/changes/<cambio>/`.
3. **Revisar la propuesta.** Es el momento más barato para corregir. Comprobad el alcance, los supuestos, los casos de error y qué queda fuera. Pedid los cambios en la misma sesión y haced commit de la propuesta.
4. **Implementar.** No ve la conversación: solo cuenta lo escrito en los documentos.
5. **Verificar.** Compara el código con las specs, las tareas y el diseño, y entrega un informe.
6. **Leer el informe.** Si hay hallazgos CRITICAL, corregidlos y repetid `/os-verify`. Si el error está en la spec, corregid primero la spec.
7. **Archivar.** Fusiona las specs del cambio en `openspec/specs/`. Revisad ese diff antes del commit.

### Ejemplo para empezar
Un cambio pequeño sirve para conocer el flujo:

```
/os-propose cambio llamado add-slugify: función slugify(texto) que pasa a minúsculas, quita tildes y une las palabras con guiones. Con tests y sin dependencias.
/os-apply add-slugify
/os-verify add-slugify
/os-archive add-slugify
```

## Recomendaciones
- **Cambios pequeños:** uno por objetivo y por rama de git. Si la lista de tareas es muy larga, divididlo.
- **Nada solo en el chat:** si una decisión importa, tiene que estar en la propuesta, porque apply y verify no leen la conversación.
- **No cambiéis el modelo a mano:** cada comando pone el suyo. En las fases de sesión actual el cambio dura un turno: si respondéis después, contesta el modelo de la sesión.
- **Empezad cada cambio con `/clear`:** el plan y el avance están en ficheros, no se pierde nada. No lo hagáis entre explore y propose, que comparten conversación.
- **No os saltéis verify antes de archivar:** archive usa un modelo pequeño y no revisa el código.
- **Commits** al aprobar la propuesta, al terminar la implementación verificada y al archivar.

## Configuración
Editad `sdd.config.yaml` **del proyecto** y aplicad los cambios desde su carpeta:

```bash
node ~/soft/sdd-template/bin/sdd.mjs sync .
```

| Para cambiar | Dónde |
|---|---|
| Modelos y subagente de cada fase, agentes | `sdd.config.yaml` |
| Órdenes que no piden confirmación | `claudeAllow` en `sdd.config.yaml`, p. ej. `["Bash(npm test *)"]` |
| Stack y reglas de los documentos | `openspec/config.yaml` (no necesita `sync`) |

- Si en Windows Claude Code usa PowerShell, repetid cada regla de `claudeAllow` como `PowerShell(...)`.
- En Linux las skills de `.claude/skills` son enlaces a `.agents/skills`. Si en Windows git los deja como ficheros de texto, ejecutad `sync`, que los cambia por copias. Para conservar los enlaces, activad el modo de desarrollador y `git config --global core.symlinks true` antes de clonar.
- No editéis los comandos `os-*` ni las skills `openspec-*`: se regeneran con cada `sync`.
- Quitar una regla de `claudeAllow` no la borra de `.claude/settings.json`.
- El `sdd.config.yaml` de la plantilla solo da los valores iniciales de los proyectos nuevos.

### Modelo y subagente por fase
```yaml
phases:
  apply:  { model: medium, subagent: true }    # un nivel de "models"
  verify: { model: { claude: opus, opencode: opencode-go/kimi-k3 }, subagent: true }
```

- `subagent: true` ejecuta la fase en un subagente sin historial; `false`, en la sesión actual. Dejad en `false` las que preguntan cosas (explore, propose y archive).
- Los agentes no leen este fichero: tras cambiarlo, ejecutad `sync` y volved a abrir el agente.
- Los proyectos que usan `context: clean | current` siguen funcionando.

### Varios proveedores en OpenCode
Cada nivel o fase puede usar un proveedor distinto (suscripción de Claude, OpenCode Go...). Los nombres disponibles salen de `opencode models`. Claude Code solo usa los modelos del proveedor con el que está configurado.

## Ver qué hacen los subagentes en OpenCode
[opencode-agents-monitor](https://github.com/Dqz00116/opencode-agents-monitor) añade a la barra lateral el estado de cada subagente: herramienta en curso, contexto, tiempo, modelo y coste, con acceso a su sesión. Es un plugin de terceros (MIT) que cada persona instala si quiere. Para OpenCode 2.x solo existe en beta:

```bash
opencode plugin add opencode-agents-monitor@beta
```

Queda en `~/.config/opencode/cli.json`. Si la barra está oculta, pulsad `ctrl+x` y luego `b`.

## Actualizar OpenSpec
Usad `sdd sync`, **no `openspec update`**, que usa vuestro perfil global y puede dejar el proyecto sin `verify`. Se conservan las specs, los cambios y la configuración.

Con `openspec.version: latest` (valor por defecto) la plantilla no comprueba la versión: actualizar es responsabilidad vuestra.

1. Actualizad OpenSpec en el equipo (`npm install -g @fission-ai/openspec@latest`) y ejecutad `npm test` en la plantilla.
2. En cada proyecto, con todo en git, ejecutad `sync`, revisad `git diff` y haced commit.

Actualizad todo el equipo a la vez: con versiones distintas, cada `sync` cambiaría las skills. La CI (la de la plantilla y la de `--stack node`) usa siempre la última publicada, así que una versión nueva puede hacerla fallar sin cambios vuestros.

Para fijar una versión, poned `openspec.version: "x.y.z"` en el `sdd.config.yaml` del proyecto (y en su CI): `sync` avisará si la instalada no coincide. Los proyectos creados antes tienen un número: cambiadlo a `latest` si no lo queréis fijado.

## Problemas frecuentes
| Síntoma | Solución |
|---|---|
| No aparece `/os-init` | Ejecutad `setup` y volved a abrir el agente |
| No aparecen `/os-propose` y los demás | Volved a abrir el agente en la carpeta del proyecto |
| Pide permiso para la orden `openspec` | Aceptad el diálogo de confianza de la carpeta. Las órdenes encadenadas pueden pedirlo igualmente |
| Aviso de versión de OpenSpec | Es informativo: instalad la versión indicada o poned `openspec.version: latest`. Con varias instalaciones de Node, `which -a openspec` muestra cuál se usa |
| OpenCode responde con otro modelo | Corregid `models` en `sdd.config.yaml` y ejecutad `sync` |
