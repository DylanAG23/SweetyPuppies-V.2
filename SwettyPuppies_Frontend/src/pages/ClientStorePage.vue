<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { apiGet, apiPost } from '@/lib/api'
import { navigateTo } from '@/lib/navigation'
import { logoutToLogin, requireRole } from '@/lib/session'
import ClientSiteHeader from '@/components/ClientSiteHeader.vue'

type StoreCategory = {
  id: string
  nombre: string
  descripcion: string | null
  activo: boolean
  articulos_activos: number
}

type StoreArticle = {
  id: string
  categoria_id: string | null
  categoria_nombre: string | null
  nombre: string
  descripcion: string | null
  precio: number
  stock: number
  sku: string | null
  imagen_url: string | null
  activo: boolean
  created_at: string
  updated_at: string
  agotado: boolean
  stock_bajo: boolean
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
  created_at?: string
  updated_at?: string
  items: CartItem[]
  totalItems: number
  total: number
}

type StoreSummary = {
  articulosDisponibles: number
  articulosAgotados: number
  categoriasDisponibles: number
  articulosStockBajo: number
  carritoItems: number
  carritoTotal: number
  lowStockThreshold: number
}

type StoreResponse = {
  success: boolean
  articulos: StoreArticle[]
  categorias: StoreCategory[]
  carrito: CartSnapshot
  filtros: {
    search: string
    categoryId: string | null
  }
  resumen: StoreSummary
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
const pendingArticleId = ref('')

const categories = ref<StoreCategory[]>([])
const articles = ref<StoreArticle[]>([])
const cart = ref<CartSnapshot>({
  id: '',
  cliente_id: null,
  estado: 'activo',
  items: [],
  totalItems: 0,
  total: 0,
})
const summary = ref<StoreSummary>({
  articulosDisponibles: 0,
  articulosAgotados: 0,
  categoriasDisponibles: 0,
  articulosStockBajo: 0,
  carritoItems: 0,
  carritoTotal: 0,
  lowStockThreshold: 3,
})

const searchTerm = ref('')
const selectedCategory = ref('')
const draftQuantities = ref<Record<string, number>>({})

const summaryCards = computed(() => [
  { label: 'Listos para llevar', value: String(summary.value.articulosDisponibles), tone: 'mint' },
  { label: 'Categorias bonitas', value: String(summary.value.categoriasDisponibles), tone: 'sky' },
  { label: 'Stock bajito', value: String(summary.value.articulosStockBajo), tone: 'amber' },
  { label: 'En tu carrito', value: String(cart.value.totalItems || 0), tone: 'rose' },
])

const cartPreviewItems = computed(() => cart.value.items.slice(0, 3))

onMounted(async () => {
  document.body.className = 'cliente-portal-body'

  const session = requireRole('cliente')
  if (!session) {
    loading.value = false
    return
  }

  await loadStore()
})

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) {
      toast.value = ''
    }
  }, 3000)
}

function buildQuery() {
  const query = new URLSearchParams()
  if (searchTerm.value.trim()) {
    query.set('search', searchTerm.value.trim())
  }
  if (selectedCategory.value) {
    query.set('categoriaId', selectedCategory.value)
  }

  return query.toString() ? `?${query.toString()}` : ''
}

function syncDraftQuantities() {
  const nextDrafts: Record<string, number> = { ...draftQuantities.value }

  for (const article of articles.value) {
    const current = Number(nextDrafts[article.id] || 1)
    if (article.stock <= 0) {
      nextDrafts[article.id] = 1
      continue
    }

    nextDrafts[article.id] = Math.min(Math.max(current, 1), article.stock)
  }

  draftQuantities.value = nextDrafts
}

function syncCart(nextCart: CartSnapshot) {
  cart.value = nextCart
  summary.value = {
    ...summary.value,
    carritoItems: nextCart.totalItems || 0,
    carritoTotal: nextCart.total || 0,
  }
}

async function loadStore() {
  loading.value = true
  error.value = ''

  try {
    const data = await apiGet<StoreResponse>(`/api/cliente/tienda${buildQuery()}`)
    categories.value = data.categorias || []
    articles.value = data.articulos || []
    syncCart(data.carrito)
    summary.value = data.resumen || summary.value
    searchTerm.value = data.filtros?.search || searchTerm.value
    selectedCategory.value = data.filtros?.categoryId || ''
    syncDraftQuantities()
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar la tienda'
  } finally {
    loading.value = false
  }
}

async function applyFilters() {
  await loadStore()
}

async function clearFilters() {
  searchTerm.value = ''
  selectedCategory.value = ''
  await loadStore()
}

function articleInitials(article: StoreArticle) {
  return article.nombre
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function stockLabel(article: StoreArticle) {
  if (article.agotado) return 'Agotado'
  if (article.stock_bajo) return `Ultimas ${article.stock} unidades`
  return `${article.stock} unidades disponibles`
}

function stockTone(article: StoreArticle) {
  if (article.agotado) return 'danger'
  if (article.stock_bajo) return 'warning'
  return 'healthy'
}

function setDraftQuantity(article: StoreArticle, rawValue: string | number) {
  if (article.stock <= 0) {
    draftQuantities.value[article.id] = 1
    return
  }

  const numericValue = Number(rawValue)
  if (!Number.isFinite(numericValue)) {
    draftQuantities.value[article.id] = 1
    return
  }

  draftQuantities.value[article.id] = Math.min(Math.max(Math.round(numericValue), 1), article.stock)
}

async function addToCart(article: StoreArticle) {
  if (article.stock <= 0 || actionLoading.value) {
    return
  }

  pendingArticleId.value = article.id
  actionLoading.value = true
  error.value = ''

  try {
    const quantity = Math.min(Math.max(Number(draftQuantities.value[article.id] || 1), 1), article.stock)
    const data = await apiPost<CartMutationResponse>('/api/cliente/carrito/items', {
      articuloId: article.id,
      cantidad: quantity,
    })

    syncCart(data.carrito)
    showToast(data.message)
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo agregar el articulo al carrito'
  } finally {
    actionLoading.value = false
    pendingArticleId.value = ''
  }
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
  <main class="store-page">
    <section v-if="loading" class="store-shell state-card">
      <h1>Cargando tienda...</h1>
      <p>Estamos preparando el catalogo mas lindo para tu mascota.</p>
    </section>

    <template v-else>
      <ClientSiteHeader :current-path="currentPath" />

      <section v-if="error && !articles.length" class="store-shell state-card">
        <h1>No pudimos abrir la tienda</h1>
        <p>{{ error }}</p>
        <div class="state-actions">
          <a href="/cliente" class="btn-secundario" @click.prevent="goTo('/cliente')">Volver al inicio</a>
          <button type="button" class="btn-enviar" @click="logoutToLogin">Cerrar sesion</button>
        </div>
      </section>

      <template v-else>
        <section class="store-shell hero-card">
          <div class="hero-copy">
            <span class="store-pill">Tienda Sweety Puppies</span>
            <h1>Descubre juguetes, accesorios y cuidados para consentir a tu mascota</h1>
            <p>
              Explora articulos activos del local, mira su stock disponible y agrega todo al carrito
              sin afectar todavia el inventario real.
            </p>
          </div>

          <div class="summary-grid">
            <article v-for="card in summaryCards" :key="card.label" class="summary-card" :data-tone="card.tone">
              <span>{{ card.label }}</span>
              <strong>{{ card.value }}</strong>
            </article>
          </div>
        </section>

        <section class="store-shell filters-card">
          <div class="filters-top">
            <div>
              <span class="section-kicker">Filtros suaves</span>
              <h2>Encuentra rapido el articulo ideal</h2>
            </div>
            <div class="filter-actions">
              <button type="button" class="btn-secundario small" @click="clearFilters">Limpiar</button>
              <button type="button" class="btn-enviar small" @click="applyFilters">Aplicar</button>
            </div>
          </div>

          <div class="filters-grid">
            <label class="field field-wide">
              <span>Buscar por nombre</span>
              <input
                v-model.trim="searchTerm"
                type="text"
                class="field-control"
                placeholder="Ej: pelota, collar, shampoo"
              >
            </label>

            <label class="field">
              <span>Categoria</span>
              <select v-model="selectedCategory" class="field-control">
                <option value="">Todas las categorias</option>
                <option v-for="category in categories" :key="category.id" :value="category.id">
                  {{ category.nombre }} ({{ category.articulos_activos }})
                </option>
              </select>
            </label>
          </div>
        </section>

        <section class="store-shell content-layout">
          <div class="catalog-panel soft-card">
            <div class="section-head">
              <div>
                <span class="section-kicker">Catalogo activo</span>
                <h2>{{ articles.length }} articulos pensados para ellos</h2>
              </div>
              <span class="list-counter">
                {{ summary.articulosAgotados }} agotados · stock bajo desde {{ summary.lowStockThreshold }}
              </span>
            </div>

            <div v-if="error" class="inline-alert">{{ error }}</div>

            <div v-if="!articles.length" class="empty-state">
              <h3>No encontramos articulos con esos filtros</h3>
              <p>Prueba otra categoria o limpia la busqueda para ver todo el catalogo activo.</p>
            </div>

            <div v-else class="catalog-grid">
              <article
                v-for="article in articles"
                :key="article.id"
                class="product-card"
                :data-tone="stockTone(article)"
              >
                <div class="product-media">
                  <img v-if="article.imagen_url" :src="article.imagen_url" :alt="article.nombre">
                  <span v-else>{{ articleInitials(article) }}</span>
                </div>

                <div class="product-copy">
                  <div class="product-top">
                    <span class="category-chip">{{ article.categoria_nombre || 'Tienda' }}</span>
                    <span class="stock-chip" :data-tone="stockTone(article)">{{ stockLabel(article) }}</span>
                  </div>

                  <h3>{{ article.nombre }}</h3>
                  <p>{{ article.descripcion || 'Articulo ideal para complementar el cuidado y diversion de tu mascota.' }}</p>
                </div>

                <div class="product-footer">
                  <div class="price-block">
                    <strong>{{ formatCurrency(article.precio) }}</strong>
                    <small>Precio por unidad</small>
                  </div>

                  <div class="product-actions">
                    <label class="quantity-field">
                      <span>Cantidad</span>
                      <input
                        :value="draftQuantities[article.id] || 1"
                        type="number"
                        min="1"
                        :max="Math.max(article.stock, 1)"
                        class="field-control"
                        :disabled="article.stock <= 0"
                        @input="setDraftQuantity(article, ($event.target as HTMLInputElement).value)"
                      >
                    </label>

                    <button
                      type="button"
                      class="btn-enviar"
                      :disabled="actionLoading || article.stock <= 0"
                      @click="addToCart(article)"
                    >
                      {{
                        pendingArticleId === article.id && actionLoading
                          ? 'Agregando...'
                          : article.stock <= 0
                            ? 'Sin stock'
                            : 'Agregar al carrito'
                      }}
                    </button>
                  </div>
                </div>
              </article>
            </div>
          </div>

          <aside class="cart-panel soft-card">
            <div class="section-head">
              <div>
                <span class="section-kicker">Carrito activo</span>
                <h2>Tu seleccion actual</h2>
              </div>
              <div class="side-actions">
                <button type="button" class="btn-secundario small" @click="goTo('/cliente/carrito')">
                  Abrir carrito
                </button>
                <button type="button" class="btn-enviar small" @click="goTo('/cliente/pedido')">
                  Ver resumen
                </button>
              </div>
            </div>

            <div class="cart-summary-card">
              <div>
                <span>Total articulos</span>
                <strong>{{ cart.totalItems }}</strong>
              </div>
              <div>
                <span>Total estimado</span>
                <strong>{{ formatCurrency(cart.total) }}</strong>
              </div>
            </div>

            <div v-if="!cart.items.length" class="empty-mini">
              Aun no has agregado articulos. Cuando elijas algo, aqui veras un resumen bonito de tu carrito.
            </div>

            <div v-else class="cart-preview-list">
              <article v-for="item in cartPreviewItems" :key="item.id" class="cart-preview-item">
                <div class="preview-copy">
                  <strong>{{ item.nombre }}</strong>
                  <span>{{ item.cantidad }} und · {{ formatCurrency(item.subtotal) }}</span>
                </div>
                <span class="preview-stock" :data-tone="item.disponible ? 'healthy' : 'danger'">
                  {{ item.disponible ? 'Listo' : 'Revisar' }}
                </span>
              </article>
            </div>

            <div class="cart-note">
              El stock no se descuenta todavia. La confirmacion real se hara cuando exista pedido y pago.
            </div>
          </aside>
        </section>

        <div v-if="toast" class="toast">{{ toast }}</div>
      </template>
    </template>
  </main>
</template>

<style scoped>
.store-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: calc(var(--platform-topbar-height, 86px) + 20px) 24px 64px;
  background:
    radial-gradient(circle at top left, rgba(255, 225, 240, 0.96), transparent 28%),
    radial-gradient(circle at top right, rgba(215, 239, 255, 0.9), transparent 26%),
    linear-gradient(180deg, #fff8fc 0%, #fffdf7 54%, #f8fbff 100%);
}

.store-shell {
  margin-left: calc(var(--platform-sidebar-width, 272px) + 24px);
  margin-bottom: 22px;
}

.soft-card,
.hero-card,
.filters-card,
.state-card {
  border-radius: 32px;
  border: 1px solid rgba(238, 206, 226, 0.92);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 24px 56px rgba(207, 153, 183, 0.12);
}

.hero-card,
.filters-card,
.state-card,
.catalog-panel,
.cart-panel {
  padding: 24px;
}

.hero-card {
  display: grid;
  gap: 22px;
}

.hero-copy h1,
.state-card h1,
.section-head h2,
.filters-top h2 {
  margin: 0;
  color: #8f176e;
}

.hero-copy p,
.state-card p,
.empty-state p,
.cart-note {
  color: #6e5568;
  line-height: 1.7;
}

.store-pill,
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
  grid-template-columns: repeat(4, minmax(0, 1fr));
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
  font-size: 1.9rem;
}

.summary-card[data-tone='mint'] {
  background: linear-gradient(180deg, rgba(240, 255, 247, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='sky'] {
  background: linear-gradient(180deg, rgba(238, 247, 255, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='amber'] {
  background: linear-gradient(180deg, rgba(255, 248, 232, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='rose'] {
  background: linear-gradient(180deg, rgba(255, 238, 245, 0.98), rgba(255, 255, 255, 0.96));
}

.filters-top,
.section-head,
.filter-actions,
.side-actions,
.product-top,
.product-footer,
.cart-summary-card {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.filters-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.8fr);
  gap: 16px;
}

.field {
  display: grid;
  gap: 8px;
}

.field-wide {
  grid-column: span 1;
}

.field span,
.quantity-field span {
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

.content-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(320px, 0.8fr);
  gap: 22px;
  align-items: start;
}

.list-counter {
  color: #7c6777;
  font-weight: 700;
}

.catalog-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.product-card {
  padding: 18px;
  border-radius: 28px;
  border: 1px solid rgba(234, 204, 222, 0.92);
  background: rgba(255, 253, 254, 0.96);
  display: grid;
  gap: 16px;
}

.product-card[data-tone='warning'] {
  background: linear-gradient(180deg, rgba(255, 248, 232, 0.96), rgba(255, 255, 255, 0.96));
}

.product-card[data-tone='danger'] {
  background: linear-gradient(180deg, rgba(255, 239, 243, 0.96), rgba(255, 255, 255, 0.96));
}

.product-media {
  width: 100%;
  min-height: 220px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255, 227, 240, 0.96), rgba(227, 238, 255, 0.92));
  display: grid;
  place-items: center;
  color: #8f176e;
  font-size: 2rem;
  font-weight: 800;
}

.product-media img {
  width: 100%;
  height: 220px;
  object-fit: cover;
}

.product-copy h3 {
  margin: 0 0 8px;
  color: #5f214c;
  font-size: 1.18rem;
}

.product-copy p {
  margin: 0;
  color: #71596b;
  line-height: 1.65;
}

.category-chip,
.stock-chip,
.preview-stock {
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

.stock-chip[data-tone='healthy'],
.preview-stock[data-tone='healthy'] {
  background: rgba(228, 244, 255, 0.98);
  color: #2f709c;
}

.stock-chip[data-tone='warning'] {
  background: rgba(255, 239, 194, 0.98);
  color: #926314;
}

.stock-chip[data-tone='danger'],
.preview-stock[data-tone='danger'] {
  background: rgba(255, 221, 227, 0.98);
  color: #a33b47;
}

.price-block {
  display: grid;
  gap: 4px;
}

.price-block strong {
  color: #8f176e;
  font-size: 1.35rem;
}

.price-block small {
  color: #7d6476;
}

.product-actions {
  display: grid;
  gap: 10px;
  width: 100%;
  justify-items: stretch;
}

.quantity-field {
  display: grid;
  gap: 8px;
  min-width: 0;
  width: 100%;
}

.product-footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(150px, 176px);
  gap: 16px;
  align-items: end;
}

.quantity-field .field-control {
  text-align: center;
  padding-inline: 14px;
}

.cart-summary-card {
  margin-top: 18px;
  padding: 18px;
  border-radius: 24px;
  background: linear-gradient(135deg, rgba(255, 240, 248, 0.98), rgba(238, 247, 255, 0.96));
}

.cart-summary-card div {
  display: grid;
  gap: 6px;
}

.cart-summary-card span {
  color: #7d6477;
}

.cart-summary-card strong {
  color: #8f176e;
  font-size: 1.3rem;
}

.cart-preview-list {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}

.cart-preview-item {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: center;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1px solid rgba(234, 206, 224, 0.86);
  background: rgba(255, 254, 255, 0.94);
}

.preview-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.preview-copy strong {
  color: #5f214c;
}

.preview-copy span {
  color: #7a6274;
  font-size: 0.92rem;
}

.cart-note,
.inline-alert,
.empty-state,
.empty-mini {
  margin-top: 16px;
  padding: 16px 18px;
  border-radius: 20px;
  background: rgba(255, 244, 247, 0.95);
  color: #7c4d63;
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

.state-actions {
  display: flex;
  gap: 12px;
  margin-top: 16px;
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

@media (max-width: 1220px) {
  .summary-grid,
  .catalog-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .content-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 980px) {
  .store-page {
    padding: calc(var(--platform-topbar-height, 86px) + 30px) 18px 34px;
  }

  .store-shell {
    margin-left: 0;
  }

  .summary-grid,
  .catalog-grid,
  .filters-grid {
    grid-template-columns: 1fr;
  }

  .product-footer,
  .filters-top,
  .section-head,
  .cart-summary-card {
    flex-direction: column;
  }

  .product-actions {
    justify-items: stretch;
  }

  .product-footer {
    grid-template-columns: 1fr;
  }

  .quantity-field {
    min-width: 100%;
  }
}
</style>
