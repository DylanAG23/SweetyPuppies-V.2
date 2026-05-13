<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { apiDelete, apiGet, apiPatch } from '@/lib/api'
import { navigateTo } from '@/lib/navigation'
import { logoutToLogin, requireRole } from '@/lib/session'
import ClientSiteHeader from '@/components/ClientSiteHeader.vue'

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
  created_at?: string
  updated_at?: string
  items: CartItem[]
  totalItems: number
  total: number
}

type CartResponse = {
  success: boolean
  carrito: CartSnapshot
}

type CartMutationResponse = {
  success: boolean
  message: string
  carrito: CartSnapshot
}

const currentPath = window.location.pathname.toLowerCase()
const loading = ref(true)
const actionLoading = ref(false)
const error = ref('')
const toast = ref('')
const pendingItemId = ref('')

const cart = ref<CartSnapshot>({
  id: '',
  cliente_id: null,
  estado: 'activo',
  items: [],
  totalItems: 0,
  total: 0,
})

const summaryCards = computed(() => [
  { label: 'Productos distintos', value: String(cart.value.items.length), tone: 'sky' },
  { label: 'Unidades en carrito', value: String(cart.value.totalItems), tone: 'rose' },
  { label: 'Total estimado', value: formatCurrency(cart.value.total), tone: 'mint' },
])

onMounted(async () => {
  document.body.className = 'cliente-portal-body'

  const session = requireRole('cliente')
  if (!session) {
    loading.value = false
    return
  }

  await loadCart()
})

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) {
      toast.value = ''
    }
  }, 3000)
}

async function loadCart() {
  loading.value = true
  error.value = ''

  try {
    const data = await apiGet<CartResponse>('/api/cliente/carrito')
    cart.value = data.carrito
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar tu carrito'
  } finally {
    loading.value = false
  }
}

function productInitials(item: CartItem) {
  return item.nombre
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function statusLabel(item: CartItem) {
  if (!item.articulo_activo) return 'Inactivo'
  if (item.agotado) return 'Agotado'
  if (item.supera_stock) return 'Ajustar cantidad'
  if (item.stock_bajo) return `Quedan ${item.stock_actual}`
  return `Stock ${item.stock_actual}`
}

function statusTone(item: CartItem) {
  if (!item.articulo_activo || item.agotado || item.supera_stock) return 'danger'
  if (item.stock_bajo) return 'warning'
  return 'healthy'
}

async function updateQuantity(item: CartItem, nextQuantity: number) {
  if (actionLoading.value || nextQuantity <= 0) {
    return
  }

  pendingItemId.value = item.id
  actionLoading.value = true
  error.value = ''

  try {
    const data = await apiPatch<CartMutationResponse>(`/api/cliente/carrito/items/${item.id}`, {
      cantidad: nextQuantity,
    })
    cart.value = data.carrito
    showToast(data.message)
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo actualizar la cantidad'
  } finally {
    actionLoading.value = false
    pendingItemId.value = ''
  }
}

async function removeItem(item: CartItem) {
  if (actionLoading.value) {
    return
  }

  pendingItemId.value = item.id
  actionLoading.value = true
  error.value = ''

  try {
    const data = await apiDelete<CartMutationResponse>(`/api/cliente/carrito/items/${item.id}`)
    cart.value = data.carrito
    showToast(data.message)
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo eliminar el articulo'
  } finally {
    actionLoading.value = false
    pendingItemId.value = ''
  }
}

function canIncrease(item: CartItem) {
  return item.articulo_activo && item.stock_actual > item.cantidad && !item.agotado
}

function formatCurrency(value: number | string | null | undefined) {
  const amount = Number(value || 0)
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount)
}

function goTo(path: string) {
  navigateTo(path)
}
</script>

<template>
  <main class="cart-page">
    <section v-if="loading" class="cart-shell state-card">
      <h1>Cargando carrito...</h1>
      <p>Estamos organizando tus articulos favoritos.</p>
    </section>

    <template v-else>
      <ClientSiteHeader :current-path="currentPath" />

      <section v-if="error && !cart.items.length" class="cart-shell state-card">
        <h1>No pudimos abrir tu carrito</h1>
        <p>{{ error }}</p>
        <div class="state-actions">
          <a href="/cliente/tienda" class="btn-secundario" @click.prevent="goTo('/cliente/tienda')">Ir a tienda</a>
          <button type="button" class="btn-enviar" @click="logoutToLogin">Cerrar sesion</button>
        </div>
      </section>

      <template v-else>
        <section class="cart-shell hero-card">
          <div class="hero-copy">
            <span class="cart-pill">Carrito activo</span>
            <h1>Revisa tus articulos antes de continuar con pedido y pago</h1>
            <p>
              Aqui puedes aumentar, disminuir o eliminar productos. El inventario real solo se descontara
              cuando el flujo de pedido y pago quede confirmado.
            </p>
          </div>

          <div class="summary-grid">
            <article v-for="card in summaryCards" :key="card.label" class="summary-card" :data-tone="card.tone">
              <span>{{ card.label }}</span>
              <strong>{{ card.value }}</strong>
            </article>
          </div>
        </section>

        <section class="cart-shell content-layout">
          <div class="items-panel soft-card">
            <div class="section-head">
              <div>
                <span class="section-kicker">Tus elegidos</span>
                <h2>{{ cart.items.length }} productos listos para revisar</h2>
              </div>
              <button type="button" class="btn-secundario small" @click="goTo('/cliente/tienda')">
                Seguir comprando
              </button>
            </div>

            <div v-if="error" class="inline-alert">{{ error }}</div>

            <div v-if="!cart.items.length" class="empty-state">
              <h3>Tu carrito esta vacio</h3>
              <p>Explora la tienda y agrega juguetes, accesorios o productos de cuidado para tu mascota.</p>
              <button type="button" class="btn-enviar" @click="goTo('/cliente/tienda')">Abrir tienda</button>
            </div>

            <div v-else class="items-list">
              <article v-for="item in cart.items" :key="item.id" class="cart-item-card" :data-tone="statusTone(item)">
                <div class="item-main">
                  <div class="item-media">
                    <img v-if="item.imagen_url" :src="item.imagen_url" :alt="item.nombre">
                    <span v-else>{{ productInitials(item) }}</span>
                  </div>

                  <div class="item-copy">
                    <div class="item-top">
                      <span class="category-chip">{{ item.categoria_nombre || 'Tienda' }}</span>
                      <span class="stock-chip" :data-tone="statusTone(item)">{{ statusLabel(item) }}</span>
                    </div>

                    <h3>{{ item.nombre }}</h3>
                    <p>{{ item.descripcion || 'Producto seleccionado para tu mascota.' }}</p>

                    <div class="item-price-row">
                      <span>{{ formatCurrency(item.precio_unitario) }} por unidad</span>
                      <strong>{{ formatCurrency(item.subtotal) }}</strong>
                    </div>
                  </div>
                </div>

                <div class="item-actions">
                  <div class="stepper">
                    <button
                      type="button"
                      class="stepper-button"
                      :disabled="actionLoading || item.cantidad <= 1"
                      @click="updateQuantity(item, item.cantidad - 1)"
                    >
                      -
                    </button>
                    <span class="stepper-value">
                      {{ pendingItemId === item.id && actionLoading ? '...' : item.cantidad }}
                    </span>
                    <button
                      type="button"
                      class="stepper-button"
                      :disabled="actionLoading || !canIncrease(item)"
                      @click="updateQuantity(item, item.cantidad + 1)"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    class="btn-ghost"
                    :disabled="actionLoading"
                    @click="removeItem(item)"
                  >
                    Eliminar
                  </button>
                </div>
              </article>
            </div>
          </div>

          <aside class="summary-panel soft-card">
            <div class="section-head">
              <div>
                <span class="section-kicker">Resumen</span>
                <h2>Asi va tu carrito</h2>
              </div>
            </div>

            <div class="summary-box">
              <div class="summary-row">
                <span>Productos distintos</span>
                <strong>{{ cart.items.length }}</strong>
              </div>
              <div class="summary-row">
                <span>Unidades totales</span>
                <strong>{{ cart.totalItems }}</strong>
              </div>
              <div class="summary-row total">
                <span>Total estimado</span>
                <strong>{{ formatCurrency(cart.total) }}</strong>
              </div>
            </div>

            <div class="info-card">
              El stock aun no se descuenta del inventario. Este carrito sirve para preparar la compra antes
              del pedido y del pago.
            </div>

            <div class="checkout-actions">
              <button type="button" class="btn-enviar" @click="goTo('/cliente/pedido')">
                Ir al resumen de pedido
              </button>
              <button type="button" class="btn-secundario" @click="goTo('/cliente/tienda')">
                Seguir comprando
              </button>
            </div>
          </aside>
        </section>

        <div v-if="toast" class="toast">{{ toast }}</div>
      </template>
    </template>
  </main>
</template>

<style scoped>
.cart-page {
  min-height: 100vh;
  padding: 32px 24px 64px;
  background:
    radial-gradient(circle at top left, rgba(255, 226, 241, 0.95), transparent 30%),
    radial-gradient(circle at top right, rgba(222, 241, 255, 0.88), transparent 24%),
    linear-gradient(180deg, #fff8fc 0%, #fffdf8 54%, #f8fbff 100%);
}

.cart-shell {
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
.items-panel,
.summary-panel {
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
.empty-state p,
.info-card,
.inline-alert {
  color: #6e5568;
  line-height: 1.7;
}

.cart-pill,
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

.content-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(300px, 0.85fr);
  gap: 22px;
  align-items: start;
}

.section-head,
.item-main,
.item-top,
.item-price-row,
.summary-row,
.state-actions {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.items-list {
  display: grid;
  gap: 16px;
  margin-top: 18px;
}

.cart-item-card {
  padding: 18px;
  border-radius: 28px;
  border: 1px solid rgba(234, 204, 222, 0.92);
  background: rgba(255, 253, 254, 0.96);
  display: grid;
  gap: 18px;
}

.cart-item-card[data-tone='warning'] {
  background: linear-gradient(180deg, rgba(255, 248, 232, 0.96), rgba(255, 255, 255, 0.96));
}

.cart-item-card[data-tone='danger'] {
  background: linear-gradient(180deg, rgba(255, 239, 243, 0.96), rgba(255, 255, 255, 0.96));
}

.item-main {
  align-items: center;
}

.item-media {
  width: 110px;
  height: 110px;
  flex: 0 0 110px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255, 227, 240, 0.96), rgba(227, 238, 255, 0.92));
  display: grid;
  place-items: center;
  color: #8f176e;
  font-size: 1.5rem;
  font-weight: 800;
}

.item-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.item-copy {
  min-width: 0;
  display: grid;
  gap: 10px;
}

.item-copy h3 {
  margin: 0;
  color: #5f214c;
}

.item-copy p {
  margin: 0;
  color: #71596b;
}

.category-chip,
.stock-chip {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
}

.category-chip {
  background: rgba(243, 236, 255, 0.92);
  color: #704f92;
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

.item-price-row span {
  color: #775f72;
}

.item-price-row strong {
  color: #8f176e;
  font-size: 1.2rem;
}

.item-actions {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: center;
}

.stepper {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  border-radius: 18px;
  border: 1px solid rgba(224, 198, 217, 0.95);
  background: rgba(255, 251, 254, 0.95);
}

.stepper-button {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  border: none;
  background: linear-gradient(135deg, #ff84b7, #ff9bc7);
  color: #fff;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.stepper-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.stepper-value {
  min-width: 28px;
  text-align: center;
  color: #5f214c;
  font-weight: 800;
}

.summary-box,
.info-card,
.checkout-actions,
.inline-alert,
.empty-state {
  margin-top: 18px;
  padding: 18px;
  border-radius: 22px;
}

.summary-box {
  background: linear-gradient(135deg, rgba(255, 240, 248, 0.98), rgba(238, 247, 255, 0.96));
}

.summary-row {
  align-items: center;
  padding: 8px 0;
}

.summary-row span {
  color: #775f72;
}

.summary-row strong {
  color: #5f214c;
}

.summary-row.total {
  margin-top: 10px;
  padding-top: 14px;
  border-top: 1px solid rgba(221, 196, 215, 0.95);
}

.summary-row.total strong {
  color: #8f176e;
  font-size: 1.3rem;
}

.info-card,
.inline-alert,
.empty-state {
  background: rgba(255, 244, 247, 0.95);
  color: #7c4d63;
}

.checkout-actions {
  padding: 0;
  display: grid;
  gap: 12px;
  background: transparent;
}

.btn-enviar,
.btn-secundario,
.btn-ghost {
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

.btn-ghost {
  background: rgba(255, 249, 252, 0.96);
  color: #8d5677;
  border: 1px dashed rgba(204, 160, 188, 0.92);
}

.btn-enviar:hover,
.btn-secundario:hover,
.btn-ghost:hover {
  transform: translateY(-1px);
}

.btn-enviar:disabled,
.btn-secundario:disabled,
.btn-ghost:disabled {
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
  .cart-page {
    padding: 86px 18px 34px;
  }

  .cart-shell {
    margin-left: 0;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }

  .section-head,
  .item-main,
  .item-actions,
  .item-top,
  .item-price-row,
  .state-actions {
    flex-direction: column;
  }

  .item-media {
    width: 100%;
    height: 220px;
    flex: none;
  }
}
</style>
