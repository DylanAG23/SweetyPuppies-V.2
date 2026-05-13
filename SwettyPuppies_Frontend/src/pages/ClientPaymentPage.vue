<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { apiGet, apiPost } from '@/lib/api'
import { navigateTo } from '@/lib/navigation'
import { logoutToLogin, requireRole } from '@/lib/session'
import ClientSiteHeader from '@/components/ClientSiteHeader.vue'

type PaymentMethod = {
  value: 'efectivo' | 'nequi' | 'daviplata' | 'tarjeta_simulada' | 'transferencia'
  label: string
  description: string
}

type OrderItem = {
  id: string
  pedidoId: string
  articuloId: string | null
  nombreArticulo: string
  precioUnitario: number
  cantidad: number
  subtotal: number
  imagenUrl: string | null
  stockActual: number | null
  articuloActivo: boolean | null
  createdAt: string
}

type AppointmentSummary = {
  id: string
  fecha: string
  horaInicio: string | null
  horaFinEstimada: string | null
  estado: string
  precioBase: number | null
  precioCalculado: number | null
  precioFinal: number | null
  mascota: {
    id: string
    nombre: string
    raza: string | null
    tamano: string | null
    tipoPelaje: string | null
    fotoUrl: string | null
  }
  servicioPrincipal: {
    id: string
    nombre: string
  }
  serviciosAdicionales: Array<{
    id: string
    nombre: string
    precio: number | null
  }>
}

type PaymentAttempt = {
  id: string
  estado: string
  metodoPago: string
  monto: number
  referenciaPago: string | null
  respuestaSimulada: Record<string, unknown> | null
  fechaPago: string | null
  createdAt: string
  updatedAt?: string
}

type PaymentOrder = {
  id: string
  clienteId: string
  citaId: string | null
  numeroPedido: string
  estado: string
  subtotalCita: number
  subtotalArticulos: number
  total: number
  metodoPago: string | null
  observaciones: string | null
  createdAt: string
  updatedAt: string
  cita: AppointmentSummary | null
  items: OrderItem[]
  ultimoPago: PaymentAttempt | null
}

type PaymentWidgetResponse = {
  success: boolean
  pedido: PaymentOrder
  metodosPago: PaymentMethod[]
}

type PaymentResult = {
  id: string
  pedidoId: string
  estado: string
  metodoPago: string
  monto: number
  referenciaPago: string | null
  respuestaSimulada: Record<string, unknown> | null
  fechaPago: string | null
  createdAt: string
  updatedAt: string
}

type PaymentConfirmResponse = {
  success: boolean
  aprobado: boolean
  message: string
  pedido: PaymentOrder
  pago: PaymentResult
}

const currentPath = window.location.pathname.toLowerCase()
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const toast = ref('')

const order = ref<PaymentOrder | null>(null)
const methods = ref<PaymentMethod[]>([])
const paymentAttempt = ref<PaymentAttempt | null>(null)

const selectedMethod = ref<PaymentMethod['value']>('efectivo')
const cardForm = ref({
  titular: '',
  numeroTarjeta: '',
  fecha: '',
  cvv: '',
})

const orderIdFromQuery = ref('')

const selectedMethodMeta = computed(() => methods.value.find((item) => item.value === selectedMethod.value) || null)
const isCardMethod = computed(() => selectedMethod.value === 'tarjeta_simulada')
const orderPaid = computed(() => order.value?.estado === 'pagado')
const showAttemptFeedback = computed(() => Boolean(paymentAttempt.value))

onMounted(async () => {
  document.body.className = 'cliente-portal-body'

  const session = requireRole('cliente')
  if (!session) {
    loading.value = false
    return
  }

  const query = new URLSearchParams(window.location.search)
  orderIdFromQuery.value = query.get('pedidoId') || ''

  await loadWidget()
})

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) {
      toast.value = ''
    }
  }, 3200)
}

function buildWidgetQuery() {
  if (!orderIdFromQuery.value) {
    return ''
  }

  const query = new URLSearchParams({ pedidoId: orderIdFromQuery.value })
  return `?${query.toString()}`
}

async function loadWidget() {
  loading.value = true
  error.value = ''

  try {
    const data = await apiGet<PaymentWidgetResponse>(`/api/cliente/pagos/widget${buildWidgetQuery()}`)
    order.value = data.pedido
    methods.value = data.metodosPago
    selectedMethod.value = (data.pedido.metodoPago as PaymentMethod['value']) || data.metodosPago[0]?.value || 'efectivo'
    paymentAttempt.value = data.pedido.ultimoPago
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar el widget de pago'
  } finally {
    loading.value = false
  }
}

async function confirmPayment() {
  if (!order.value || saving.value || orderPaid.value) {
    return
  }

  saving.value = true
  error.value = ''

  try {
    const payload = {
      pedidoId: order.value.id,
      metodoPago: selectedMethod.value,
      titular: cardForm.value.titular,
      numeroTarjeta: cardForm.value.numeroTarjeta,
      fecha: cardForm.value.fecha,
      cvv: cardForm.value.cvv,
    }

    const data = await apiPost<PaymentConfirmResponse>('/api/cliente/pagos/confirmar', payload)
    order.value = data.pedido
    paymentAttempt.value = data.pago
    showToast(data.message)
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo confirmar el pago simulado'
  } finally {
    saving.value = false
  }
}

function paymentTone() {
  if (!paymentAttempt.value) return 'neutral'
  return paymentAttempt.value.estado === 'aprobado' ? 'success' : 'danger'
}

function paymentTitle() {
  if (!paymentAttempt.value) return 'Aun no has confirmado el pago'
  return paymentAttempt.value.estado === 'aprobado' ? 'Pago aprobado' : 'Pago rechazado'
}

function paymentMessage() {
  if (!paymentAttempt.value) {
    return 'Selecciona un metodo de pago simulado y confirma el pedido cuando todo este correcto.'
  }

  const respuesta = paymentAttempt.value.respuestaSimulada || {}
  const reason = typeof respuesta.razon === 'string' ? respuesta.razon : null
  if (paymentAttempt.value.estado === 'aprobado') {
    return `Referencia simulada: ${paymentAttempt.value.referenciaPago || 'Sin referencia'}.`
  }

  return reason || 'El intento de pago fue rechazado por la validacion simulada.'
}

function productInitials(item: OrderItem) {
  return item.nombreArticulo
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function cardExample() {
  return '4242 4242 4242 4242'
}

function servicePrice() {
  return Number(order.value?.cita?.precioFinal || order.value?.cita?.precioCalculado || order.value?.cita?.precioBase || 0)
}

function formatCurrency(value: number | string | null | undefined) {
  const amount = Number(value || 0)
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount)
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Fecha por confirmar'
  const parsedDate = new Date(value.includes('T') ? value : `${value}T00:00:00`)
  if (Number.isNaN(parsedDate.getTime())) {
    return 'Fecha por confirmar'
  }

  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsedDate)
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return 'Sin fecha'
  const parsedDate = new Date(value)
  if (Number.isNaN(parsedDate.getTime())) {
    return 'Sin fecha'
  }

  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsedDate)
}

function formatTime(value: string | null | undefined) {
  if (!value) return 'Hora por confirmar'
  return value.slice(0, 5)
}

function goTo(path: string) {
  navigateTo(path)
}
</script>

<template>
  <main class="payment-page">
    <section v-if="loading" class="payment-shell state-card">
      <h1>Preparando pago simulado...</h1>
      <p>Estamos revisando tu pedido antes de confirmar el pago.</p>
    </section>

    <template v-else>
      <ClientSiteHeader :current-path="currentPath" />

      <section v-if="error && !order" class="payment-shell state-card">
        <h1>No pudimos abrir el pago</h1>
        <p>{{ error }}</p>
        <div class="state-actions">
          <a href="/cliente/pedido" class="btn-secundario" @click.prevent="goTo('/cliente/pedido')">Volver al pedido</a>
          <button type="button" class="btn-enviar" @click="logoutToLogin">Cerrar sesion</button>
        </div>
      </section>

      <template v-else-if="order">
        <section class="payment-shell hero-card">
          <div class="hero-copy">
            <span class="payment-pill">Pago simulado</span>
            <h1>Confirma el pedido {{ order.numeroPedido }} sin usar pasarela real</h1>
            <p>
              El pago es completamente local y controlado. Aqui solo simulamos la aprobacion o rechazo
              para cerrar el flujo del pedido y descontar stock cuando corresponda.
            </p>
          </div>

          <div class="hero-stats">
            <article class="stat-card">
              <span>Total del pedido</span>
              <strong>{{ formatCurrency(order.total) }}</strong>
            </article>
            <article class="stat-card">
              <span>Estado actual</span>
              <strong>{{ order.estado }}</strong>
            </article>
            <article class="stat-card">
              <span>Creado</span>
              <strong>{{ formatDate(order.createdAt) }}</strong>
            </article>
          </div>
        </section>

        <section class="payment-shell content-layout">
          <div class="main-panel">
            <article class="soft-card order-resume-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Resumen del pedido</span>
                  <h2>Todo lo que vas a pagar</h2>
                </div>
                <button type="button" class="btn-secundario small" @click="goTo('/cliente/pedido')">
                  Volver al resumen
                </button>
              </div>

              <div v-if="order.cita" class="appointment-card">
                <div class="appointment-head">
                  <div>
                    <strong>Cita incluida</strong>
                    <span>{{ order.cita.servicioPrincipal.nombre }}</span>
                  </div>
                  <strong>{{ formatCurrency(servicePrice()) }}</strong>
                </div>
                <p>
                  {{ order.cita.mascota.nombre }} · {{ formatDate(order.cita.fecha) }} ·
                  {{ formatTime(order.cita.horaInicio) }} - {{ formatTime(order.cita.horaFinEstimada) }}
                </p>

                <div v-if="order.cita.serviciosAdicionales.length" class="addons-list">
                  <div v-for="addon in order.cita.serviciosAdicionales" :key="addon.id" class="addon-row">
                    <span>{{ addon.nombre }}</span>
                    <strong>{{ formatCurrency(addon.precio) }}</strong>
                  </div>
                </div>
              </div>

              <div v-if="order.items.length" class="items-list">
                <article v-for="item in order.items" :key="item.id" class="item-row">
                  <div class="item-media">
                    <img v-if="item.imagenUrl" :src="item.imagenUrl" :alt="item.nombreArticulo">
                    <span v-else>{{ productInitials(item) }}</span>
                  </div>
                  <div class="item-copy">
                    <strong>{{ item.nombreArticulo }}</strong>
                    <p>{{ item.cantidad }} und · {{ formatCurrency(item.precioUnitario) }} c/u</p>
                  </div>
                  <strong class="item-total">{{ formatCurrency(item.subtotal) }}</strong>
                </article>
              </div>

              <div v-else class="empty-mini">
                Este pedido no incluye articulos. Solo se pagara la cita asociada.
              </div>
            </article>

            <article class="soft-card payment-method-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Widget de pago</span>
                  <h2>Selecciona un metodo de pago simulado</h2>
                </div>
              </div>

              <div class="method-grid">
                <button
                  v-for="method in methods"
                  :key="method.value"
                  type="button"
                  class="method-option"
                  :class="{ active: selectedMethod === method.value }"
                  @click="selectedMethod = method.value"
                >
                  <strong>{{ method.label }}</strong>
                  <span>{{ method.description }}</span>
                </button>
              </div>

              <div v-if="selectedMethodMeta" class="method-note">
                {{ selectedMethodMeta.description }}
              </div>

              <div v-if="isCardMethod" class="card-form">
                <label class="field field-wide">
                  <span>Nombre del titular</span>
                  <input
                    v-model.trim="cardForm.titular"
                    type="text"
                    class="field-control"
                    placeholder="Ej: Sara Prueba"
                  >
                </label>

                <label class="field field-wide">
                  <span>Numero de tarjeta simulado</span>
                  <input
                    v-model.trim="cardForm.numeroTarjeta"
                    type="text"
                    class="field-control"
                    :placeholder="cardExample()"
                  >
                </label>

                <label class="field">
                  <span>Fecha</span>
                  <input
                    v-model.trim="cardForm.fecha"
                    type="text"
                    class="field-control"
                    placeholder="MM/YY"
                  >
                </label>

                <label class="field">
                  <span>CVV simulado</span>
                  <input
                    v-model.trim="cardForm.cvv"
                    type="password"
                    class="field-control"
                    placeholder="123"
                  >
                </label>
              </div>

              <div class="privacy-card">
                No guardamos numeros reales de tarjeta, no llamamos terceros y solo conservamos una referencia segura del intento simulado.
              </div>
            </article>
          </div>

          <aside class="side-panel">
            <article class="soft-card confirmation-card" :data-tone="paymentTone()">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Confirmacion</span>
                  <h2>{{ paymentTitle() }}</h2>
                </div>
              </div>

              <div class="payment-breakdown">
                <div class="payment-row">
                  <span>Subtotal cita</span>
                  <strong>{{ formatCurrency(order.subtotalCita) }}</strong>
                </div>
                <div class="payment-row">
                  <span>Subtotal articulos</span>
                  <strong>{{ formatCurrency(order.subtotalArticulos) }}</strong>
                </div>
                <div class="payment-row total">
                  <span>Total a pagar</span>
                  <strong>{{ formatCurrency(order.total) }}</strong>
                </div>
              </div>

              <div v-if="showAttemptFeedback" class="attempt-card" :data-tone="paymentTone()">
                <strong>{{ paymentTitle() }}</strong>
                <p>{{ paymentMessage() }}</p>
                <span v-if="paymentAttempt?.fechaPago">Fecha: {{ formatDateTime(paymentAttempt.fechaPago) }}</span>
              </div>

              <div v-if="error" class="inline-alert">{{ error }}</div>

              <div class="action-stack">
                <button
                  type="button"
                  class="btn-enviar"
                  :disabled="saving || orderPaid"
                  @click="confirmPayment"
                >
                  {{
                    orderPaid
                      ? 'Pedido ya pagado'
                      : saving
                        ? 'Confirmando pago...'
                        : `Confirmar ${selectedMethodMeta?.label || 'pago'}`
                  }}
                </button>
                <button type="button" class="btn-secundario" @click="goTo('/cliente/pedido')">
                  Volver al pedido
                </button>
              </div>
            </article>
          </aside>
        </section>

        <div v-if="toast" class="toast">{{ toast }}</div>
      </template>
    </template>
  </main>
</template>

<style scoped>
.payment-page {
  min-height: 100vh;
  padding: 32px 24px 64px;
  background:
    radial-gradient(circle at top left, rgba(255, 226, 241, 0.95), transparent 30%),
    radial-gradient(circle at top right, rgba(220, 240, 255, 0.88), transparent 24%),
    linear-gradient(180deg, #fff8fc 0%, #fffdf8 54%, #f8fbff 100%);
}

.payment-shell {
  margin-left: calc(var(--platform-sidebar-width, 272px) + 24px);
  margin-bottom: 22px;
}

.soft-card,
.hero-card,
.state-card {
  border-radius: 32px;
  border: 1px solid rgba(238, 206, 226, 0.92);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 24px 56px rgba(207, 153, 183, 0.12);
}

.hero-card,
.state-card,
.order-resume-card,
.payment-method-card,
.confirmation-card {
  padding: 24px;
}

.hero-card {
  display: grid;
  gap: 22px;
}

.hero-copy h1,
.state-card h1,
.section-head h2 {
  margin: 0;
  color: #8f176e;
}

.hero-copy p,
.state-card p,
.privacy-card,
.inline-alert,
.empty-mini,
.attempt-card p {
  color: #6e5568;
  line-height: 1.7;
}

.payment-pill,
.section-kicker {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(252, 224, 239, 0.95), rgba(236, 233, 255, 0.92));
  color: #8f176e;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.hero-stats,
.section-head,
.state-actions,
.appointment-head,
.item-row,
.payment-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.stat-card {
  padding: 18px;
  border-radius: 24px;
  border: 1px solid rgba(238, 209, 226, 0.88);
  background: linear-gradient(180deg, rgba(255, 244, 249, 0.96), rgba(255, 255, 255, 0.96));
  display: grid;
  gap: 10px;
}

.stat-card span {
  color: #7a6476;
}

.stat-card strong {
  color: #742058;
  font-size: 1.4rem;
}

.content-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(320px, 0.85fr);
  gap: 22px;
  align-items: start;
}

.main-panel,
.side-panel,
.items-list,
.addons-list,
.action-stack,
.payment-breakdown,
.card-form {
  display: grid;
  gap: 18px;
}

.appointment-card,
.privacy-card,
.attempt-card,
.inline-alert,
.empty-mini {
  margin-top: 18px;
  padding: 16px 18px;
  border-radius: 22px;
  background: rgba(255, 244, 247, 0.95);
  color: #7c4d63;
}

.appointment-head strong,
.item-total {
  color: #8f176e;
}

.appointment-card p {
  margin: 10px 0 0;
  color: #6f5769;
}

.addons-list {
  margin-top: 14px;
}

.addon-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #6f5769;
}

.item-row {
  padding: 16px;
  border-radius: 24px;
  border: 1px solid rgba(234, 206, 224, 0.88);
  background: rgba(255, 254, 255, 0.94);
  align-items: center;
}

.item-media {
  width: 82px;
  height: 82px;
  flex: 0 0 82px;
  border-radius: 22px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255, 227, 240, 0.96), rgba(227, 238, 255, 0.92));
  display: grid;
  place-items: center;
  color: #8f176e;
  font-size: 1.15rem;
  font-weight: 800;
}

.item-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.item-copy {
  min-width: 0;
  flex: 1;
}

.item-copy strong {
  color: #5f214c;
}

.item-copy p {
  margin: 6px 0 0;
  color: #755d70;
}

.method-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 18px;
}

.method-option {
  padding: 18px;
  border-radius: 22px;
  border: 1px solid rgba(229, 198, 219, 0.9);
  background: rgba(255, 251, 254, 0.95);
  text-align: left;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.method-option strong,
.method-option span {
  display: block;
}

.method-option strong {
  color: #5f214c;
}

.method-option span {
  margin-top: 8px;
  color: #765e70;
}

.method-option.active,
.method-option:hover {
  transform: translateY(-1px);
  border-color: rgba(201, 116, 173, 0.92);
  box-shadow: 0 16px 34px rgba(205, 136, 177, 0.16);
}

.method-note {
  margin-top: 14px;
  color: #7a6174;
}

.field {
  display: grid;
  gap: 8px;
}

.field-wide {
  grid-column: span 2;
}

.field span {
  color: #6c5367;
  font-weight: 700;
}

.field-control {
  width: 100%;
  min-height: 48px;
  padding: 0 16px;
  border-radius: 18px;
  border: 1px solid rgba(223, 188, 209, 0.92);
  background: rgba(255, 251, 254, 0.95);
  color: #513748;
  font: inherit;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.field-control:focus {
  outline: none;
  border-color: rgba(206, 110, 169, 0.9);
  box-shadow: 0 0 0 4px rgba(240, 194, 222, 0.35);
  transform: translateY(-1px);
}

.confirmation-card[data-tone='success'] {
  background: linear-gradient(180deg, rgba(241, 255, 247, 0.98), rgba(255, 255, 255, 0.96));
}

.confirmation-card[data-tone='danger'] {
  background: linear-gradient(180deg, rgba(255, 239, 243, 0.98), rgba(255, 255, 255, 0.96));
}

.payment-row {
  align-items: center;
}

.payment-row span {
  color: #755d70;
}

.payment-row strong {
  color: #5f214c;
}

.payment-row.total {
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid rgba(221, 196, 215, 0.95);
}

.payment-row.total strong {
  color: #8f176e;
  font-size: 1.3rem;
}

.attempt-card[data-tone='success'] {
  background: rgba(228, 247, 236, 0.98);
  color: #2c6f4a;
}

.attempt-card[data-tone='danger'] {
  background: rgba(255, 232, 236, 0.98);
  color: #9b3947;
}

.attempt-card strong,
.attempt-card span {
  display: block;
}

.attempt-card span {
  margin-top: 8px;
}

.btn-enviar,
.btn-secundario {
  min-height: 46px;
  padding: 0 18px;
  border-radius: 18px;
  border: none;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease;
}

.btn-enviar {
  background: linear-gradient(135deg, #ff84b7, #ff9bc7);
  color: #fff;
  box-shadow: 0 14px 28px rgba(219, 95, 153, 0.2);
}

.btn-secundario {
  background: rgba(245, 238, 246, 0.95);
  color: #6d4f66;
  border: 1px solid rgba(224, 198, 217, 0.95);
}

.btn-enviar:hover,
.btn-secundario:hover {
  transform: translateY(-1px);
}

.btn-enviar:disabled,
.btn-secundario:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.small {
  min-height: 40px;
  padding: 0 14px;
  font-size: 0.92rem;
}

.toast {
  position: fixed;
  right: 28px;
  bottom: 28px;
  z-index: 90;
  padding: 14px 18px;
  border-radius: 18px;
  background: rgba(67, 41, 65, 0.94);
  color: #fff;
  box-shadow: 0 16px 36px rgba(43, 24, 41, 0.28);
}

@media (max-width: 1180px) {
  .content-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 980px) {
  .payment-page {
    padding: 86px 18px 34px;
  }

  .payment-shell {
    margin-left: 0;
  }

  .hero-stats,
  .method-grid {
    grid-template-columns: 1fr;
  }

  .field-wide {
    grid-column: span 1;
  }

  .section-head,
  .state-actions,
  .appointment-head,
  .item-row,
  .payment-row {
    flex-direction: column;
  }

  .item-media {
    width: 100%;
    height: 220px;
    flex: none;
  }
}
</style>
