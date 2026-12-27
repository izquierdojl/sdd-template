# {{name}}

Responde en español.

## Objetivo
(Describid aquí qué hace el proyecto y para quién.)

## Forma de trabajo
Los cambios siguen OpenSpec: las specs vigentes están en `openspec/specs/` y los cambios en curso en `openspec/changes/`.

1. `/os-explore` y `/os-propose`: aclarar y escribir la propuesta.
2. Una persona revisa la propuesta.
3. `/os-apply` y `/os-verify`: implementar y verificar.
4. Una persona lee el informe de verificación.
5. `/os-archive`: archivar el cambio.

El stack y las restricciones están en `openspec/config.yaml`. Los modelos de cada fase, en `sdd.config.yaml` (aplicar con `sdd sync`).
