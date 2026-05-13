<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { apiGet, apiPost } from '@/lib/api'
import { navigateTo } from '@/lib/navigation'
import { logoutToLogin, requireRole } from '@/lib/session'
import ClientSiteHeader from '@/components/ClientSiteHeader.vue'

type CurrentAppointment = {
  id: string
  mascotaId: string
  mascotaNombre: string
  mascotaRaza: string | null
  mascotaTamano: string | null
  mascotaTipoPelaje: string | null
  mascotaFotoUrl: string | null
  servicioNombre: string
  fecha: string
  horaInicio: string | null
  horaFinEstimada: string | null
  estado: 'pendiente' | 'confirmada' | 'en_atencion'
  precioBase: number | null
  precioCalculado: number | null
  precioFinal: number | null
  precioMostrado: number | null
}

type AppointmentDetail = {
  id: string
  fecha: string
  horaInicio: string | null
  horaFinEstimada: string | null
  estado: 'pendiente' | 'confirmada' | 'en_atencion'
  estadoPelajeReportado: string | null
  comportamientoReportado: string | null
  fotoEstadoActualUrl: string | null
  observacionesCliente: string | null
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

type CartItem = {
  id: string
  carrito_id: string
  articulo_id: string
  cantidad: number
  precio_unitario: number
  subtotal: number
  created_at: string
  updated_at: string
  nombre: string
  descripcion: string | null
  imagen_url: string | null
  stock_actual: number
  articulo_activo: boolean
  categoria_nombre: string | null
  agotado: boolean
  stock_bajo: boolean
  supera_stock: boolean
  disponible: boolean
}

type CartSnapshot = {
  id: string
  cliente_id: string | null
  estado: string
  items: CartItem[]
  totalItems: number
  total: number
}

type OrderSummary = {
  subtotalCita: number
  subtotalArticulos: number
  totalGeneral: number
  puedeCrearPedido: boolean
  bloqueos: string[]
}

type OrderSummaryResponse = {
  success: boolean
  citasDisponibles: CurrentAppointment[]
  citaSeleccionada: AppointmentDetail | null
  carrito: CartSnapshot
  resumen: OrderSummary
}

type OrderCreated = {
  id: string
  clienteId: string
  citaId: string | null
  numeroPedido: string
  estado: string
  subtotalCita: number
  subtotalArticulos: number
  total: number
  createdAt: string
  itemsCount: number
  citaIncluida: boolean
}

type OrderCreateResponse = {
  success: boolean
  message: string
  pedido: OrderCreated
}

const currentPath = window.location.pathname.toLowerCase()
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const toast = ref('')
const selectedAppointmentId = ref('')
const initializedSelection = ref(false)

const appointments = ref<CurrentAppointment[]>([])
const selectedAppointment = ref<AppointmentDetail | null>(null)
const cart = ref<CartSnapshot>({
  id: '',
  cliente_id: null,
  estado: 'activo',
  items: [],
  totalItems: 0,
  total: 0,
})
const summary = ref<OrderSummary>({
  subtotalCita: 0,
  subtotalArticulos: 0,
  totalGeneral: 0,
  puedeCrearPedido: false,
  bloqueos: [],
})
const createdOrder = ref<OrderCreated | null>(null)

const hasCheckoutContent = computed(() => Boolean(selectedAppointment.value || cart.value.items.length))

const summaryCards = computed(() => [
  { label: 'Subtotal cita', value: formatCurrency(summary.value.subtotalCita), tone: 'sky' },
  { label: 'Subtotal articulos', value: formatCurrency(summary.value.subtotalArticulos), tone: 'rose' },
  { label: 'Total general', value: formatCurrency(summary.value.totalGeneral), tone: 'mint' },
])

onMounted(async () => {
  document.body.className = 'cliente-portal-body'

  const session = requireRole('cliente')
  if (!session) {
    loading.value = false
    return
  }

  await loadSummary()
})

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) {
      toast.value = ''
    }
  }, 3200)
}

function buildSummaryQuery() {
  const query = new URLSearchParams()
  if (selectedAppointmentId.value) {
    query.set('citaId', selectedAppointmentId.value)
  }

  return query.toString() ? `?${query.toString()}` : ''
}

async function loadSummary() {
  loading.value = true
  error.value = ''

  try {
    const data = await apiGet<OrderSummaryResponse>(`/api/cliente/pedidos/resumen${buildSummaryQuery()}`)
    appointments.value = data.citasDisponibles || []
    selectedAppointment.value = data.citaSeleccionada
    cart.value = data.carrito
    summary.value = data.resumen

    if (!initializedSelection.value) {
      selectedAppointmentId.value = data.citaSeleccionada?.id || ''
      initializedSelection.value = true
    } else if (selectedAppointmentId.value && !appointments.value.some((item) => item.id === selectedAppointmentId.value)) {
      selectedAppointmentId.value = data.citaSeleccionada?.id || ''
    }
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar el resumen del pedido'
  } finally {
    loading.value = false
  }
}

async function selectAppointment(appointmentId: string) {
  if (saving.value) {
    return
  }

  selectedAppointmentId.value = appointmentId
  createdOrder.value = null
  await loadSummary()
}

async function clearAppointmentSelection() {
  if (saving.value) {
    return
  }

  selectedAppointmentId.value = ''
  createdOrder.value = null
  await loadSummary()
}

async function createOrder() {
  if (!summary.value.puedeCrearPedido || saving.value) {
    return
  }

  saving.value = true
  error.value = ''

  try {
    const data = await apiPost<OrderCreateResponse>('/api/cliente/pedidos', {
      citaId: selectedAppointment.value?.id || null,
    })
    createdOrder.value = data.pedido
    showToast(data.message)
    selectedAppointmentId.value = ''
    await loadSummary()
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo crear el pedido'
  } finally {
    saving.value = false
  }
}

function appointmentPrice() {
  return Number(
    selectedAppointment.value?.precioFinal ||
      selectedAppointment.value?.precioCalculado ||
      selectedAppointment.value?.precioBase ||
      0
  )
}

function productInitials(item: CartItem) {
  return item.nombre
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function appointmentStateLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function cartItemStatus(item: CartItem) {
  if (!item.articulo_activo) return 'Inactivo'
  if (item.agotado) return 'Agotado'
  if (item.supera_stock) return `Ajusta a ${item.stock_actual}`
  if (item.stock_bajo) return `Quedan ${item.stock_actual}`
  return 'Disponible'
}

function cartItemTone(item: CartItem) {
  if (!item.articulo_activo || item.agotado || item.supera_stock) return 'danger'
  if (item.stock_bajo) return 'warning'
  return 'healthy'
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

function formatTime(value: string | null | undefined) {
  if (!value) return 'Hora por confirmar'
  return value.slice(0, 5)
}

function goTo(path: string) {
  navigateTo(path)
}
</script>

<template>
  <main class="order-page">
    <section v-if="loading" class="order-shell state-card">
      <h1>Preparando resumen de pedido...</h1>
      <p>Estamos uniendo tu cita y tus articulos en una sola vista.</p>
    </section>

    <template v-else>
      <ClientSiteHeader :current-path="currentPath" />

      <section v-if="error && !hasCheckoutContent && !appointments.length" class="order-shell state-card">
        <h1>No pudimos abrir el resumen del pedido</h1>
        <p>{{ error }}</p>
        <div class="state-actions">
          <a href="/cliente/carrito" class="btn-secundario" @click.prevent="goTo('/cliente/carrito')">Volver al carrito</a>
          <button type="button" class="btn-enviar" @click="logoutToLogin">Cerrar sesion</button>
        </div>
      </section>

      <template v-else>
        <section class="order-shell hero-card">
          <div class="hero-copy">
            <span class="order-pill">Resumen antes del pago</span>
            <h1>Revisa en una sola pantalla tu cita y los articulos del carrito</h1>
            <p>
              Aqui unificamos el servicio agendado y los productos elegidos para crear un pedido
              pendiente de pago, sin tocar aun inventario ni estado final de la cita.
            </p>
          </div>

          <div class="summary-grid">
            <article v-for="card in summaryCards" :key="card.label" class="summary-card" :data-tone="card.tone">
              <span>{{ card.label }}</span>
              <strong>{{ card.value }}</strong>
            </article>
          </div>
        </section>

        <section v-if="createdOrder" class="order-shell success-card">
          <div>
            <span class="section-kicker">Pedido creado</span>
            <h2>{{ createdOrder.numeroPedido }}</h2>
            <p>
              El pedido quedo en estado <strong>{{ createdOrder.estado }}</strong> con un total de
              <strong>{{ formatCurrency(createdOrder.total) }}</strong>.
            </p>
          </div>
          <div class="success-actions">
            <button type="button" class="btn-secundario small" @click="goTo('/cliente/tienda')">Volver a tienda</button>
            <button
              type="button"
              class="btn-enviar small"
              @click="goTo(`/cliente/pago?pedidoId=${createdOrder.id}`)"
            >
              Ir al pago simulado
            </button>
          </div>
        </section>

        <section class="order-shell content-layout">
          <div class="main-panel">
            <article class="soft-card appointments-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Cita opcional</span>
                  <h2>Asocia una cita pendiente o continua solo con articulos</h2>
                </div>
                <button
                  type="button"
                  class="btn-secundario small"
                  :disabled="!selectedAppointmentId"
                  @click="clearAppointmentSelection"
                >
                  Solo articulos
                </button>
              </div>

              <div v-if="!appointments.length" class="empty-mini">
                No tienes citas activas listas para asociar. Igual puedes crear un pedido solo con articulos.
              </div>

              <div v-else class="appointment-selector">
                <button
                  v-for="appointment in appointments"
                  :key="appointment.id"
                  type="button"
                  class="appointment-option"
                  :class="{ active: selectedAppointmentId === appointment.id }"
                  @click="selectAppointment(appointment.id)"
                >
                  <strong>{{ appointment.mascotaNombre }}</strong>
                  <span>{{ appointment.servicioNombre }}</span>
                  <small>{{ formatDate(appointment.fecha) }} · {{ formatTime(appointment.horaInicio) }}</small>
                </button>
              </div>
            </article>

            <article class="soft-card appointment-detail-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Resumen de cita</span>
                  <h2>{{ selectedAppointment ? 'Servicio seleccionado' : 'Sin cita asociada' }}</h2>
                </div>
                <span v-if="selectedAppointment" class="status-chip">
                  {{ appointmentStateLabel(selectedAppointment.estado) }}
                </span>
              </div>

              <div v-if="!selectedAppointment" class="empty-state">
                <h3>Puedes seguir solo con articulos</h3>
                <p>Si deseas incluir una cita, selecciona una de las opciones activas que ves arriba.</p>
              </div>

              <div v-else class="appointment-detail">
                <div class="pet-hero">
                  <div class="pet-photo">
                    <img
                      v-if="selectedAppointment.mascota.fotoUrl"
                      :src="selectedAppointment.mascota.fotoUrl"
                      :alt="selectedAppointment.mascota.nombre"
                    >
                    <span v-else>{{ selectedAppointment.mascota.nombre.slice(0, 1).toUpperCase() }}</span>
                  </div>

                  <div class="pet-copy">
                    <h3>{{ selectedAppointment.mascota.nombre }}</h3>
                    <p>{{ selectedAppointment.mascota.raza || 'Raza no especificada' }}</p>
                    <div class="pet-meta">
                      <span>{{ selectedAppointment.mascota.tamano || 'Tamano sin dato' }}</span>
                      <span>{{ selectedAppointment.mascota.tipoPelaje || 'Pelaje sin dato' }}</span>
                    </div>
                  </div>
                </div>

                <div class="detail-grid">
                  <div>
                    <strong>Servicio principal</strong>
                    <span>{{ selectedAppointment.servicioPrincipal.nombre }}</span>
                  </div>
                  <div>
                    <strong>Fecha</strong>
                    <span>{{ formatDate(selectedAppointment.fecha) }}</span>
                  </div>
                  <div>
                    <strong>Horario</strong>
                    <span>{{ formatTime(selectedAppointment.horaInicio) }} · {{ formatTime(selectedAppointment.horaFinEstimada) }}</span>
                  </div>
                  <div>
                    <strong>Valor de la cita</strong>
                    <span>{{ formatCurrency(appointmentPrice()) }}</span>
                  </div>
                </div>

                <div v-if="selectedAppointment.serviciosAdicionales.length" class="addons-card">
                  <strong>Servicios adicionales</strong>
                  <div class="addons-list">
                    <div v-for="addon in selectedAppointment.serviciosAdicionales" :key="addon.id" class="addon-row">
                      <span>{{ addon.nombre }}</span>
                      <strong>{{ formatCurrency(addon.precio) }}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="soft-card items-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Articulos del carrito</span>
                  <h2>{{ cart.items.length }} productos incluidos en el pedido</h2>
                </div>
                <button type="button" class="btn-secundario small" @click="goTo('/cliente/carrito')">
                  Editar carrito
                </button>
              </div>

              <div v-if="!cart.items.length" class="empty-mini">
                Aun no hay articulos en el carrito. Puedes continuar con solo cita o regresar a la tienda.
              </div>

              <div v-else class="items-list">
                <article v-for="item in cart.items" :key="item.id" class="item-row">
                  <div class="item-media">
                    <img v-if="item.imagen_url" :src="item.imagen_url" :alt="item.nombre">
                    <span v-else>{{ productInitials(item) }}</span>
                  </div>

                  <div class="item-copy">
                    <div class="item-top">
                      <strong>{{ item.nombre }}</strong>
                      <span class="stock-chip" :data-tone="cartItemTone(item)">{{ cartItemStatus(item) }}</span>
                    </div>
                    <p>{{ item.descripcion || 'Producto listo para sumar al pedido.' }}</p>
                    <div class="item-meta">
                      <span>{{ item.cantidad }} und</span>
                      <span>{{ formatCurrency(item.precio_unitario) }} c/u</span>
                      <strong>{{ formatCurrency(item.subtotal) }}</strong>
                    </div>
                  </div>
                </article>
              </div>
            </article>
          </div>

          <aside class="side-panel">
            <article class="soft-card total-card">
              <div class="section-head">
                <div>
                  <span class="section-kicker">Total del pedido</span>
                  <h2>Antes del pago</h2>
                </div>
              </div>

              <div class="total-breakdown">
                <div class="total-row">
                  <span>Subtotal cita</span>
                  <strong>{{ formatCurrency(summary.subtotalCita) }}</strong>
                </div>
                <div class="total-row">
                  <span>Subtotal articulos</span>
                  <strong>{{ formatCurrency(summary.subtotalArticulos) }}</strong>
                </div>
                <div class="total-row grand">
                  <span>Total general</span>
                  <strong>{{ formatCurrency(summary.totalGeneral) }}</strong>
                </div>
              </div>

              <div v-if="summary.bloqueos.length" class="warning-card">
                <strong>Antes de crear el pedido revisa esto:</strong>
                <ul class="warning-list">
                  <li v-for="blocker in summary.bloqueos" :key="blocker">{{ blocker }}</li>
                </ul>
              </div>

              <div v-if="error" class="inline-alert">{{ error }}</div>

              <div class="action-stack">
                <button
                  type="button"
                  class="btn-enviar"
                  :disabled="!summary.puedeCrearPedido || saving"
                  @click="createOrder"
                >
                  {{ saving ? 'Creando pedido...' : 'Crear pedido pendiente de pago' }}
                </button>
                <button type="button" class="btn-secundario" @click="goTo('/cliente/tienda')">
                  Seguir comprando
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
.order-page {
  min-height: 100vh;
  padding: 32px 24px 64px;
  background:
    radial-gradient(circle at top left, rgba(255, 226, 241, 0.95), transparent 30%),
    radial-gradient(circle at top right, rgba(220, 240, 255, 0.88), transparent 24%),
    linear-gradient(180deg, #fff8fc 0%, #fffdf8 54%, #f8fbff 100%);
}

.order-shell {
  margin-left: calc(var(--platform-sidebar-width, 272px) + 24px);
  margin-bottom: 22px;
}

.soft-card,
.hero-card,
.state-card,
.success-card {
  border-radius: 32px;
  border: 1px solid rgba(238, 206, 226, 0.92);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 24px 56px rgba(207, 153, 183, 0.12);
}

.hero-card,
.state-card,
.success-card,
.appointments-card,
.appointment-detail-card,
.items-card,
.total-card {
  padding: 24px;
}

.hero-card {
  display: grid;
  gap: 22px;
}

.hero-copy h1,
.state-card h1,
.section-head h2,
.success-card h2 {
  margin: 0;
  color: #8f176e;
}

.hero-copy p,
.state-card p,
.success-card p,
.empty-state p,
.empty-mini,
.inline-alert {
  color: #6e5568;
  line-height: 1.7;
}

.order-pill,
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

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.summary-card {
  padding: 18px;
  border-radius: 24px;
  display: grid;
  gap: 10px;
  border: 1px solid rgba(239, 212, 228, 0.9);
}

.summary-card span {
  color: #7a6476;
}

.summary-card strong {
  color: #742058;
  font-size: 1.5rem;
}

.summary-card[data-tone='sky'] {
  background: linear-gradient(180deg, rgba(238, 247, 255, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='rose'] {
  background: linear-gradient(180deg, rgba(255, 238, 245, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='mint'] {
  background: linear-gradient(180deg, rgba(240, 255, 247, 0.98), rgba(255, 255, 255, 0.96));
}

.success-card,
.section-head,
.success-actions,
.item-top,
.item-meta,
.pet-hero,
.appointment-selector,
.action-stack,
.state-actions,
.total-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.success-card {
  align-items: center;
}

.content-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(320px, 0.85fr);
  gap: 22px;
  align-items: start;
}

.main-panel,
.side-panel {
  display: grid;
  gap: 22px;
}

.appointment-selector {
  flex-wrap: wrap;
  margin-top: 16px;
}

.appointment-option {
  min-width: 220px;
  padding: 16px;
  border-radius: 22px;
  border: 1px solid rgba(228, 198, 219, 0.92);
  background: rgba(255, 251, 254, 0.95);
  color: #5f214c;
  text-align: left;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.appointment-option strong,
.appointment-option span,
.appointment-option small {
  display: block;
}

.appointment-option span,
.appointment-option small {
  margin-top: 6px;
  color: #7b6174;
}

.appointment-option.active,
.appointment-option:hover {
  transform: translateY(-1px);
  border-color: rgba(201, 116, 173, 0.92);
  box-shadow: 0 16px 34px rgba(205, 136, 177, 0.16);
}

.status-chip,
.stock-chip {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
}

.status-chip {
  background: rgba(243, 236, 255, 0.92);
  color: #704f92;
}

.appointment-detail,
.addons-card,
.total-breakdown,
.warning-card,
.items-list {
  margin-top: 18px;
}

.pet-photo,
.item-media {
  width: 96px;
  height: 96px;
  flex: 0 0 96px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255, 227, 240, 0.96), rgba(227, 238, 255, 0.92));
  display: grid;
  place-items: center;
  color: #8f176e;
  font-size: 1.5rem;
  font-weight: 800;
}

.pet-photo img,
.item-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pet-copy h3,
.item-copy strong {
  margin: 0;
  color: #5f214c;
}

.pet-copy p,
.item-copy p {
  margin: 6px 0 0;
  color: #7a6274;
}

.pet-meta,
.detail-grid,
.addons-list,
.item-copy {
  display: grid;
  gap: 12px;
}

.pet-meta {
  margin-top: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.pet-meta span,
.detail-grid span {
  color: #6f5769;
}

.detail-grid {
  margin-top: 16px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.detail-grid div,
.addons-card,
.item-row,
.total-card {
  padding: 16px;
  border-radius: 24px;
  border: 1px solid rgba(234, 206, 224, 0.88);
  background: rgba(255, 254, 255, 0.94);
}

.addons-card strong {
  display: block;
  margin-bottom: 12px;
  color: #5f214c;
}

.addon-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #71596b;
}

.item-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 16px;
}

.item-copy {
  min-width: 0;
}

.item-meta {
  flex-wrap: wrap;
  color: #755d70;
}

.stock-chip[data-tone='healthy'] {
  background: rgba(228, 244, 255, 0.98);
  color: #2f709c;
}

.stock-chip[data-tone='warning'] {
  background: rgba(255, 239, 194, 0.98);
  color: #926314;
}

.stock-chip[data-tone='danger'] {
  background: rgba(255, 221, 227, 0.98);
  color: #a33b47;
}

.total-breakdown,
.action-stack {
  display: grid;
  gap: 14px;
}

.total-row {
  align-items: center;
}

.total-row span {
  color: #775f72;
}

.total-row strong {
  color: #5f214c;
}

.total-row.grand {
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px solid rgba(221, 196, 215, 0.95);
}

.total-row.grand strong {
  color: #8f176e;
  font-size: 1.3rem;
}

.warning-card,
.empty-state,
.empty-mini,
.inline-alert {
  padding: 16px 18px;
  border-radius: 20px;
  background: rgba(255, 244, 247, 0.95);
  color: #7c4d63;
}

.warning-card strong {
  display: block;
  margin-bottom: 10px;
}

.warning-list {
  margin: 0;
  padding-left: 18px;
}

.warning-list li + li {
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
  .order-page {
    padding: 86px 18px 34px;
  }

  .order-shell {
    margin-left: 0;
  }

  .summary-grid,
  .detail-grid,
  .pet-meta {
    grid-template-columns: 1fr;
  }

  .success-card,
  .section-head,
  .state-actions,
  .success-actions,
  .pet-hero,
  .item-top,
  .item-meta,
  .total-row {
    flex-direction: column;
  }

  .item-row {
    grid-template-columns: 1fr;
  }

  .item-media,
  .pet-photo {
    width: 100%;
    height: 220px;
    flex: none;
  }
}
</style>
