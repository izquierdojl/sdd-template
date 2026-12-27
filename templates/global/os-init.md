---
description: Iniciar SDD (OpenSpec y comandos os-*) en la carpeta actual
argument-hint: "[--tools claude,opencode] [--stack node]"
---
Inicia SDD en la carpeta de trabajo actual. Ejecuta esta orden una sola vez, tal cual y sin encadenarla con otras:

`{{sdd}} init . $ARGUMENTS`

No uses `openspec init`: dejaría el proyecto sin los comandos ni los modelos por fase. No añadas opciones que yo no haya escrito.
Si falla, muestra el error y para, sin intentar arreglarlo por otra vía.
Si termina bien, resume los comandos instalados y todos los avisos. Recuérdame después que cierre y vuelva a abrir el agente en esta carpeta para cargar los comandos, el modelo y los permisos, y que siga con `/os-explore` o `/os-propose`.
