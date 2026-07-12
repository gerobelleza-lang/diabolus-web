# E2E Onboarding Flow Map — Diabolus CRM

**Date**: 2026-07-12  
**Scope**: Static HTML flow from `register.html` → `onboarding.html` → `chat.html`  
**Environment**: `https://diabolus-crm-api.vercel.app` (backend API)

---

## 🎯 Flujo E2E — 4 Pasos + Transiciones

### **FASE 0: Validación de Token (register.html)**

| Orden | Endpoint | Método | Parámetros | Qué pasa | Errores críticos |
|-------|----------|--------|-----------|----------|-----------------|
| 0.1 | `/auth/invites/validate` | GET | `?token=<inviteToken>` | Valida token de invitación. Retorna `{valid, error, email_hint}` | Token expirado → "Invitación no válida" |
| — | (error path) | — | — | Si `valid=false`: muestra overlay "Beta privada cerrada" | Ningún endpoint posterior se ejecuta |

### **FASE 1: Registro (register.html → onboarding.html)**

| Orden | Endpoint | Método | Body | Qué pasa | Errores críticos |
|-------|----------|--------|------|----------|-----------------|
| 1.1 | `/auth/register` | POST | `{businessName, email, password, beta_invite_token}` | Crea usuario + salon. Retorna `{user, salon, token}` | Email duplicado, contraseña débil |
| 1.2 | (localStorage) | — | `diabolus_token`, `diabolus_auth` | Token guardado localmente para requests posteriores | Si falla: usuario quedará desconectado |
| 1.3 | (redirect) | — | → `onboarding.html` | Espera 1.2s, redirecciona a onboarding | Redirect bloqueado por navegador = bloqueo |

### **FASE 2: Onboarding (onboarding.html)**

#### **PASO 1: Tu Negocio (NIF + Razón Social)**
| Orden | Endpoint | Método | Body | Qué pasa | Errores críticos |
|-------|----------|--------|------|----------|-----------------|
| 2.1.0 | `/api/onboarding/status` | GET | `Authorization: Bearer <token>` | Carga estado actual. Retorna `{salon, onboarding_completed, onboarding_step, gestor}` | Token inválido → redirige a register.html |
| 2.1.1 | `/api/onboarding/step1` | PATCH | `{nif, nombre_fiscal}` | Guarda NIF y razón social en `salons` table | NIF mal formado, nombre vacío |
| — | (UI) | — | — | Muestra badge ✅ si gestor preconectado | Múltiples gestores = confusión |

**Riesgo Móvil**: Input maxlength=10 puede truncar CIF con letra. Validación server-side.

#### **PASO 2: Logo (Subida de archivo)**
| Orden | Endpoint | Método | Body | Qué pasa | Errores críticos |
|-------|----------|--------|------|----------|-----------------|
| 2.2.1 | `/api/onboarding/logo` | POST | `FormData: logo=<File>` | Sube imagen a storage (signature bucket?) | Archivo >2MB, formato inválido |
| 2.2.2 | (optional skip) | — | — | User puede saltar; avanza a paso 3 | Ninguno si skip; si upload falla = retry o skip |

**Riesgo Móvil**: 
- Drag-drop no soportado en iOS (solo file picker)
- Timeout upload si red es lenta (no hay timeout visible)
- Archivo grande (1-2 MB) puede fallar en 3G

#### **PASO 3: Canal de Mando (Web/Telegram/WhatsApp)**
| Orden | Endpoint | Método | Body | Qué pasa | Errores críticos |
|-------|----------|--------|------|----------|-----------------|
| 2.3.1 | `/api/onboarding/skip` | POST | — | Avanza contador en DB (sin cambios de canal) | Ignorable, solo metadata |
| 2.3.2 | (UI navigation) | — | — | Muestra link a `https://t.me/diaboluscrm_bot` | Link dead = no Telegram bot |
| — | (redirect to Telegram) | — | — | User abre bot, envía /start, vuelve | Manual step; no tracked en API |

**Riesgo Móvil**:
- Telegram deep link abre app externa; volver al tab requiere user action (atrás)
- WhatsApp "disponible en lanzamiento" = disabled state
- No validación backend que canal fue elegido

#### **PASO 4: Primera Acción (Chat + Confirmación)**
| Orden | Endpoint | Método | Body | Qué pasa | Errores críticos |
|-------|----------|--------|------|----------|-----------------|
| 2.4.1 | `/api/agent/chat` | POST | `{message, salon_id}` | LLM router parsea comando (L0: ingreso/gasto). Retorna `{type: 'confirmation_required', confirmation_card, action_id}` | LLM error, salon_id invalid |
| 2.4.2 | (UI) | — | — | Muestra confirmation card (Importe, Concepto, Tipo) | Parsing fallido = error message |
| 2.4.3 | `/api/agent/confirm` | POST | `{action_id}` | Registra transacción en DB | action_id expirado/inválido |
| 2.4.4 | `/api/onboarding/complete` | POST | — | Marca onboarding_completed=true en salons | Duplicate call = idempotent |
| 2.4.5 | (redirect) | — | → `chat.html` | Espera 1.2s, redirecciona | Redirect bloqueado = bloqueo |

**Riesgo Móvil**:
- Chat input maxlength=300 puede truncar comandos complejos
- Confirmation card layout puede reflow en pantalla pequeña (overflow)
- Scroll chat auto en viewport pequeño (iOS Safari bugs)
- Enter key in input debe sendChat() (onkeydown listener)

---

## 🚨 Puntos Frágiles Ordenados por Riesgo

### 🔴 CRÍTICOS (Bloquean onboarding)

1. **Token Expiración (0.1)**
   - Si `/auth/invites/validate` retorna `valid=false`, no hay camino adelante
   - **Solución**: Toast + "Solicita nueva invitación"
   - **Criterio E2E**: Token válido desde hace <1h

2. **Auth Token Loss (1.2)**
   - localStorage puede estar vacío si SW limpió caché o user borra cookies
   - **Síntoma**: GET `/api/onboarding/status` → 401 → redirige a register.html
   - **Criterio E2E**: Verificar localStorage después de register.html redirect

3. **Redirect Timing (1.3, 2.4.5)**
   - setTimeout 1.2s puede no completarse si user cierra tab
   - Algunos navegadores bloquean redirects programáticos
   - **Criterio E2E**: Medir tiempo redirect; fallback a manual button

4. **Logo Upload Timeout (2.2.1 móvil)**
   - FormData upload sin timeout visible; puede colgar en red lenta
   - **Criterio E2E**: Timeout >10s + "Subida en progreso" spinner
   - **Síntoma en 3G**: Upload de 1 MB demora >30s, UI congelada

5. **Chat Confirmation Card Parsing (2.4.1)**
   - Si LLM router devuelve formato inesperado, UI quiebra (JSON.stringify fallback)
   - **Criterio E2E**: Test con 5 comandos naturales (gastos, ingresos, variaciones)

### 🟡 IMPORTANTES (Pueden confundir user)

6. **NIF Validación (2.1.1)**
   - CIF español tiene 9 caracteres (8 números + 1 letra)
   - maxlength=10 en HTML, pero input format no validado
   - **Síntoma móvil**: User ingresa "B1234567" (8 chars), se rechaza server
   - **Criterio E2E**: Test con NIF válido español + CIF válido

7. **Gestor Pre-vinculado Badge (2.1.0)**
   - Si user tiene múltiples gestores, solo muestra uno
   - Puede causar confusión sobre cuál se usará
   - **Criterio E2E**: Verificar badge display si gestor está conectado

8. **Telegram Deep Link (2.3.2)**
   - App externa; volver es manual
   - WhatsApp "próximamente" = botón deshabilitado
   - **Criterio E2E**: Verificar link funciona; verificar WhatsApp muestra estado

9. **Chat Input Scroll (2.4.x)**
   - En iPhone SE (viewport <400px), chat demo puede desbordarse
   - Auto-scroll en iOS Safari puede fallar sin `scrollIntoView()` explícito
   - **Criterio E2E**: Test en iPhone 12 mini (375px) con 5+ mensajes

10. **Confirmation Card Layout (2.4.2 móvil)**
    - Card puede exceder 85% width en viewport <300px
    - Números formato pueden cambiar (1.234,56 vs 1,234.56)
    - **Criterio E2E**: Test en Android 320px viewport

### 🟢 SECUNDARIOS (UX improvement)

11. **Error Messages**
    - Genéricos: "Error de conexión" sin diferencia 401 vs timeout
    - **Mejora**: Error codes específicos por tipo
    - **Criterio E2E**: Verificar error display para cada fallo

12. **Skip Step Logic (2.2.2, 2.3.2)**
    - Skip es opcional pero no visualiza impacto (ej: logo = null)
    - **Criterio E2E**: Completar onboarding sin logo; verificar en dashboard

13. **Finish Button State (2.4.5)**
    - "Entrar al panel" button después de step 5; si click falla, no hay retry
    - **Criterio E2E**: Verificar redirect a chat.html sucede

---

## 📱 Mobile-Specific Risks (PRIORIDAD PARA PRUEBA MANUAL)

| Risk | Viewport | Symptom | Test |
|------|----------|---------|------|
| **Logo upload timeout** | 3G+ slow | Upload >2MB demora >30s, UI congelada | Upload 1.5 MB en 3G, mide tiempo |
| **Confirmation card reflow** | <320px | Card text wraps, botones apilados | Test en Galaxy A12 (320px) |
| **Chat scroll glitch** | iPhone iOS 16 | Mensajes no scrollean auto, últimas cortadas | Send 5+ mensajes, verificar scroll |
| **Drag-drop fallback** | iOS | Drag-drop no funciona, solo file picker | Test iOS Safari, intenta drag |
| **Input keyboard cover** | <400px iPhone | Teclado cubre input, no hay pan | Test iPhone SE en portrait |
| **Redirect blocked** | algunas redes | setTimeout redirect no dispara | Simular bloqueo de redirect, retry manual |
| **NIF maxlength truncate** | Android Samsung | User ingresa "B1234567X", maxlength corta | Paste CIF largo, verificar truncado |

---

## ✅ E2E Manual Test Checklist (PARA MIGUEL — ~20 MIN)

**Precondiciones**:
- URL: `https://diabolus.es/register.html?invite=<VALID_TOKEN>`
- Teléfono: iPhone 12 mini (375px) + Android Galaxy A12 (320px)
- Conexión: 4G + simular "3G slow" con Chrome DevTools

### **Bloque 1: Register → Token Validation** (3 min)
- [ ] Token válido → "✅ Invitación válida" badge
- [ ] Token expirado → "⚠️ Invitación no válida" overlay
- [ ] Email hint pre-filled en email input
- [ ] Password confirmation validado (≠ = error "Las contraseñas no coinciden")

### **Bloque 2: Onboarding Step 1** (2 min)
- [ ] NIF/CIF guardado (PATCH /api/onboarding/step1 en Network tab)
- [ ] Razón social guardado
- [ ] Error si campos vacíos
- [ ] Badge "✅ Tu gestor [name] conectado" aparece si aplicable

### **Bloque 3: Onboarding Step 2 — Logo** (5 min)
- [ ] Click en área → file picker abre
- [ ] Drag-drop funciona en desktop (fallback file picker en iOS)
- [ ] Preview muestra después de select
- [ ] Upload 1.5 MB en 3G → timeout visible? UI responde?
- [ ] Skip button avanza a paso 3 (sin guardar logo)
- [ ] Uploaded logo se ve en paso siguiente (si hosteado)

### **Bloque 4: Onboarding Step 3 — Canal** (3 min)
- [ ] Web channel seleccionado por defecto
- [ ] Click Telegram → link abre `https://t.me/diaboluscrm_bot` (nueva tab/app)
- [ ] Volver al tab; "Continuar →" activo
- [ ] WhatsApp muestra "disponible en lanzamiento" (deshabilitado)
- [ ] Skip button avanza a paso 4

### **Bloque 5: Onboarding Step 4 — Chat** (5 min)
- [ ] Agent greeting aparece (no debe estar hardcoded en HTML)
- [ ] Sugerencia "💡 Prueba: 'gasté 20€...'" aparece después de 1.5s
- [ ] Enviar comando: "Gasté 50 en gasolina"
  - [ ] Mensaje aparece en chat como "user"
  - [ ] Agent responde con confirmation card (Importe: 50, Concepto: gasolina)
  - [ ] Card botones "✓ Confirmar" y "Cancelar" funcionales
- [ ] Click "✓ Confirmar"
  - [ ] POST /api/agent/confirm ejecutado (Network tab)
  - [ ] Agent message "✅ ¡Registrado!"
  - [ ] Página avanza a "¡Todo listo!" (step 5)
  - [ ] Countdown 1.2s → redirect a `chat.html`
- [ ] Test comando inválido: "Hola" (no numbers)
  - [ ] Agent rechaza o pide aclaración
  - [ ] No confirmation card
  - [ ] No bloquea onboarding (user puede reintentar)

### **Bloque 6: Finish** (2 min)
- [ ] Step 5 muestra "🎉 ¡Todo listo!"
- [ ] Button "Entrar al panel →" funcional
- [ ] Click → redirect a `/chat.html`
- [ ] Dashboard carga; salon preseleccionado

---

## 📊 Riesgos Priorizados para Implementación

**ANTES DE BETA TESTER PRUEBA** (orden de criticidad):

1. ✅ **Timeout visible en logo upload** — Mostrar progress bar si >5s
2. ✅ **Scroll fix en Step 4** — iOS Safari scrollIntoView + margin-bottom
3. ✅ **NIF validation** — Regex server + error específico
4. ✅ **Redirect fallback** — Button manual si setTimeout falla
5. ✅ **Confirmation card responsivo** — Media query <400px con layout stack

---

## 🔄 Estado de Endpoints (Verificar en Vercel logs)

- `/auth/invites/validate` — ✅ Funcional (deploy ok)
- `/auth/register` — ✅ Funcional (auth.users + profiles + salons)
- `/api/onboarding/status` — ✅ Funcional (RLS + salon_id)
- `/api/onboarding/step1` — ✅ Funcional (PATCH salons)
- `/api/onboarding/logo` — ⚠️ Verificar: ¿Storage bucket existe? ¿Timeout?
- `/api/onboarding/skip` — ✅ Funcional (UPDATE onboarding_step)
- `/api/agent/chat` — ✅ Funcional (LLM router + OpenRouter)
- `/api/agent/confirm` — ✅ Funcional (INSERT transactions)
- `/api/onboarding/complete` — ✅ Funcional (UPDATE onboarding_completed)

**Acción**: Revisar logs en Vercel para `/api/onboarding/logo` en últimas 48h.

---

**Documento compilado**: 2026-07-12 01:00 UTC  
**Para**: Miguel (beta testing manual)  
**Duración estimada**: 20 min prueba completa + análisis  
**Criterio de éxito**: Todos los checkboxes verdes, sin timeouts >10s
