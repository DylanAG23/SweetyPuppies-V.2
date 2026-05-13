<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { apiForm, apiGet, apiPatch, apiPost } from '@/lib/api'
import { navigateTo } from '@/lib/navigation'
import { logoutToLogin, requireRole } from '@/lib/session'
import AdminSiteHeader from '@/components/AdminSiteHeader.vue'

type InventoryCategory = {
  id: string
  nombre: string
  descripcion: string | null
  activo: boolean
}

type InventorySummary = {
  total: number
  activos: number
  inactivos: number
  bajoStock: number
  agotados: number
  lowStockThreshold: number
}

type InventoryFilters = {
  search: string
  categoryId: string | null
  status: 'todos' | 'activos' | 'inactivos'
}

type InventoryArticleListItem = {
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

type InventoryMovement = {
  id: string
  tipo: 'entrada' | 'salida' | 'ajuste'
  cantidad: number
  stock_anterior: number | null
  stock_nuevo: number | null
  motivo: string | null
  pedido_id: string | null
  administrador_id: string | null
  created_at: string
  administrador_nombre: string | null
  administrador_apellido: string | null
}

type InventoryArticleDetail = InventoryArticleListItem & {
  categoria_descripcion: string | null
  movimientos: InventoryMovement[]
}

type InventoryListResponse = {
  success: boolean
  articulos: InventoryArticleListItem[]
  categorias: InventoryCategory[]
  filtros: InventoryFilters
  resumen: InventorySummary
}

type InventoryDetailResponse = {
  success: boolean
  articulo: InventoryArticleDetail
  categorias: InventoryCategory[]
}

type InventoryMutationResponse = {
  success: boolean
  message: string
  articulo: InventoryArticleListItem | InventoryArticleDetail
}

type ArticleForm = {
  categoriaId: string
  nombre: string
  descripcion: string
  precio: number | string
  stock: number | string
  sku: string
  activo: boolean
}

type StockForm = {
  tipo: 'entrada' | 'salida' | 'ajuste'
  cantidad: number | string
  stockObjetivo: number | string
  motivo: string
}

const currentPath = window.location.pathname.toLowerCase()
const loading = ref(true)
const detailLoading = ref(false)
const saving = ref(false)
const error = ref('')
const toast = ref('')

const articles = ref<InventoryArticleListItem[]>([])
const categories = ref<InventoryCategory[]>([])
const summary = ref<InventorySummary>({
  total: 0,
  activos: 0,
  inactivos: 0,
  bajoStock: 0,
  agotados: 0,
  lowStockThreshold: 5,
})

const searchTerm = ref('')
const selectedCategory = ref('')
const selectedStatus = ref<'todos' | 'activos' | 'inactivos'>('todos')

const selectedArticle = ref<InventoryArticleDetail | null>(null)
const stockArticlePreview = ref<InventoryArticleListItem | InventoryArticleDetail | null>(null)
const selectedImageFile = ref<File | null>(null)
const imagePreviewUrl = ref('')
const existingFormImageUrl = ref('')
const imageInputRef = ref<HTMLInputElement | null>(null)
const isDetailOpen = ref(false)
const isFormOpen = ref(false)
const isStockOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const formArticleId = ref<string | null>(null)

const articleForm = ref<ArticleForm>(createArticleForm())
const stockForm = ref<StockForm>(createStockForm())

const summaryCards = computed(() => [
  { label: 'Articulos registrados', value: String(summary.value.total), tone: 'pink' },
  { label: 'Activos', value: String(summary.value.activos), tone: 'mint' },
  { label: 'Stock bajo', value: String(summary.value.bajoStock), tone: 'amber' },
  { label: 'Agotados', value: String(summary.value.agotados), tone: 'rose' },
])

const activeCategories = computed(() => categories.value.filter((item) => item.activo))
const canSubmitArticleForm = computed(() => !saving.value && !!articleForm.value.categoriaId && !!articleForm.value.nombre.trim())
const canSubmitStockForm = computed(() => {
  if (saving.value) return false
  if (stockForm.value.tipo === 'ajuste') {
    return String(stockForm.value.stockObjetivo).trim() !== ''
  }
  return String(stockForm.value.cantidad).trim() !== ''
})

onMounted(async () => {
  document.body.className = 'cliente-portal-body'

  const session = requireRole('administrador')
  if (!session) {
    loading.value = false
    return
  }

  await loadInventory()
})

function createArticleForm(): ArticleForm {
  return {
    categoriaId: '',
    nombre: '',
    descripcion: '',
    precio: '',
    stock: 0,
    sku: '',
    activo: true,
  }
}

function createStockForm(): StockForm {
  return {
    tipo: 'entrada',
    cantidad: '',
    stockObjetivo: '',
    motivo: '',
  }
}

function showToast(message: string) {
  toast.value = message
  window.setTimeout(() => {
    if (toast.value === message) {
      toast.value = ''
    }
  }, 3200)
}

function goTo(path: string) {
  navigateTo(path)
}

function buildListQuery() {
  const query = new URLSearchParams()
  if (searchTerm.value.trim()) {
    query.set('search', searchTerm.value.trim())
  }
  if (selectedCategory.value) {
    query.set('categoriaId', selectedCategory.value)
  }
  if (selectedStatus.value !== 'todos') {
    query.set('estado', selectedStatus.value)
  }

  return query.toString() ? `?${query.toString()}` : ''
}

async function loadInventory() {
  loading.value = true
  error.value = ''

  try {
    const data = await apiGet<InventoryListResponse>(`/api/admin/inventario${buildListQuery()}`)
    articles.value = data.articulos || []
    categories.value = data.categorias || []
    summary.value = data.resumen || summary.value
    searchTerm.value = data.filtros?.search || searchTerm.value
    selectedCategory.value = data.filtros?.categoryId || ''
    selectedStatus.value = data.filtros?.status || 'todos'
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar el inventario'
  } finally {
    loading.value = false
  }
}

async function applyFilters() {
  await loadInventory()
}

async function clearFilters() {
  searchTerm.value = ''
  selectedCategory.value = ''
  selectedStatus.value = 'todos'
  await loadInventory()
}

async function openArticleDetail(articleId: string) {
  detailLoading.value = true
  isDetailOpen.value = true
  selectedArticle.value = null
  error.value = ''

  try {
    const data = await apiGet<InventoryDetailResponse>(`/api/admin/inventario/${articleId}`)
    selectedArticle.value = data.articulo
    categories.value = data.categorias || categories.value
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo cargar el articulo'
    isDetailOpen.value = false
  } finally {
    detailLoading.value = false
  }
}

function closeArticleDetail() {
  isDetailOpen.value = false
  selectedArticle.value = null
}

function fillArticleForm(article: InventoryArticleListItem | InventoryArticleDetail) {
  clearSelectedImage()
  existingFormImageUrl.value = article.imagen_url || ''
  articleForm.value = {
    categoriaId: article.categoria_id || '',
    nombre: article.nombre || '',
    descripcion: article.descripcion || '',
    precio: Number(article.precio) || 0,
    stock: Number(article.stock) || 0,
    sku: article.sku || '',
    activo: Boolean(article.activo),
  }
}

function openCreateForm() {
  formMode.value = 'create'
  formArticleId.value = null
  clearSelectedImage()
  existingFormImageUrl.value = ''
  articleForm.value = createArticleForm()
  if (!articleForm.value.categoriaId && activeCategories.value.length) {
    articleForm.value.categoriaId = activeCategories.value[0].id
  }
  isFormOpen.value = true
  error.value = ''
}

async function openEditForm(article: InventoryArticleListItem) {
  formMode.value = 'edit'
  formArticleId.value = article.id
  fillArticleForm(article)
  isFormOpen.value = true
  error.value = ''
}

function closeForm() {
  isFormOpen.value = false
  formArticleId.value = null
  articleForm.value = createArticleForm()
  existingFormImageUrl.value = ''
  clearSelectedImage()
}

function openStockForm(article: InventoryArticleListItem | InventoryArticleDetail) {
  stockArticlePreview.value = article
  stockForm.value = createStockForm()
  formArticleId.value = article.id
  isStockOpen.value = true
  error.value = ''
}

function closeStockForm() {
  isStockOpen.value = false
  stockArticlePreview.value = null
  stockForm.value = createStockForm()
}

function clearSelectedImage() {
  if (imagePreviewUrl.value.startsWith('blob:')) {
    URL.revokeObjectURL(imagePreviewUrl.value)
  }

  imagePreviewUrl.value = ''
  selectedImageFile.value = null

  if (imageInputRef.value) {
    imageInputRef.value.value = ''
  }
}

function handleImageSelection(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0] || null

  clearSelectedImage()

  if (!file) {
    return
  }

  selectedImageFile.value = file
  imagePreviewUrl.value = URL.createObjectURL(file)
}

function buildArticleFormData() {
  const formData = new FormData()
  formData.append('categoriaId', articleForm.value.categoriaId)
  formData.append('nombre', articleForm.value.nombre)
  formData.append('descripcion', articleForm.value.descripcion)
  formData.append('precio', String(Number(articleForm.value.precio)))
  formData.append('sku', articleForm.value.sku)
  formData.append('activo', articleForm.value.activo ? 'true' : 'false')

  if (formMode.value === 'create') {
    formData.append('stock', String(Number(articleForm.value.stock)))
  }

  if (selectedImageFile.value) {
    formData.append('imagen', selectedImageFile.value)
  }

  return formData
}

async function submitArticleForm() {
  saving.value = true
  error.value = ''

  try {
    const data =
      formMode.value === 'create'
        ? await apiForm<InventoryMutationResponse>('/api/admin/inventario', 'POST', buildArticleFormData())
        : await apiForm<InventoryMutationResponse>(
            `/api/admin/inventario/${formArticleId.value}`,
            'PATCH',
            buildArticleFormData()
          )

    showToast(data.message)
    closeForm()
    await loadInventory()
    if (data.articulo?.id) {
      await openArticleDetail(data.articulo.id)
    }
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo guardar el articulo'
  } finally {
    saving.value = false
  }
}

async function toggleArticleStatus(article: InventoryArticleListItem) {
  saving.value = true
  error.value = ''

  try {
    const data = await apiPatch<InventoryMutationResponse>(`/api/admin/inventario/${article.id}/status`, {
      activo: !article.activo,
    })

    showToast(data.message)
    await loadInventory()
    if (selectedArticle.value?.id === article.id) {
      await openArticleDetail(article.id)
    }
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo actualizar el estado'
  } finally {
    saving.value = false
  }
}

function buildStockPayload() {
  return stockForm.value.tipo === 'ajuste'
    ? {
        tipo: stockForm.value.tipo,
        stockObjetivo: Number(stockForm.value.stockObjetivo),
        motivo: stockForm.value.motivo,
      }
    : {
        tipo: stockForm.value.tipo,
        cantidad: Number(stockForm.value.cantidad),
        motivo: stockForm.value.motivo,
      }
}

async function submitStockForm() {
  if (!formArticleId.value) return

  saving.value = true
  error.value = ''

  try {
    const data = await apiPost<InventoryMutationResponse>(
      `/api/admin/inventario/${formArticleId.value}/stock`,
      buildStockPayload()
    )

    showToast(data.message)
    closeStockForm()
    await loadInventory()
    await openArticleDetail(formArticleId.value)
  } catch (caughtError) {
    error.value = caughtError instanceof Error ? caughtError.message : 'No se pudo actualizar el stock'
  } finally {
    saving.value = false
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

function formatDateTime(value: string | null) {
  if (!value) return 'Sin fecha'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'Sin fecha'
  }

  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatMovementType(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function articleAlertLabel(article: InventoryArticleListItem | InventoryArticleDetail) {
  if (article.agotado) return 'Agotado'
  if (article.stock_bajo) return 'Stock bajo'
  return 'Stock sano'
}

function articleAlertTone(article: InventoryArticleListItem | InventoryArticleDetail) {
  if (article.agotado) return 'danger'
  if (article.stock_bajo) return 'warning'
  return 'healthy'
}

function currentFormImageUrl() {
  if (imagePreviewUrl.value) {
    return imagePreviewUrl.value
  }

  return existingFormImageUrl.value
}
</script>

<template>
  <main class="inventory-page">
    <section v-if="loading" class="inventory-shell state-card">
      <h1>Cargando inventario...</h1>
      <p>Estamos preparando el catalogo de articulos y sus movimientos.</p>
    </section>

    <template v-else>
      <AdminSiteHeader :current-path="currentPath" />
      <section v-if="error && !articles.length" class="inventory-shell state-card">
        <h1>No pudimos abrir el inventario</h1>
        <p>{{ error }}</p>
        <div class="card-actions">
          <a href="/admin" class="btn-secundario" @click.prevent="goTo('/admin')">Volver al panel</a>
          <button type="button" class="btn-enviar" @click="logoutToLogin">Cerrar sesion</button>
        </div>
      </section>

      <template v-else>
      <section class="inventory-shell hero-card">
        <div class="hero-copy">
          <span class="inventory-pill">Modulo Inventario</span>
          <h1>Administra los articulos que Sweety Puppies vende en el local</h1>
          <p>
            Registra juguetes, collares, correas y productos de cuidado con control de stock,
            cambios de estado y movimientos historicos del inventario.
          </p>
        </div>

        <div class="hero-actions">
          <button type="button" class="btn-enviar" @click="openCreateForm">Nuevo articulo</button>
          <button type="button" class="btn-secundario" @click="loadInventory">Actualizar lista</button>
        </div>
      </section>

      <section class="inventory-shell summary-grid">
        <article v-for="card in summaryCards" :key="card.label" class="summary-card" :data-tone="card.tone">
          <span>{{ card.label }}</span>
          <strong>{{ card.value }}</strong>
        </article>
      </section>

      <section class="inventory-shell filters-card">
        <div class="filters-top">
          <div>
            <span class="inventory-pill subtle">Filtros</span>
            <h2>Busca por nombre, SKU, categoria y estado</h2>
          </div>
          <p class="filters-helper">
            Las alertas de stock bajo aparecen cuando el inventario cae a {{ summary.lowStockThreshold }} unidades o menos.
          </p>
        </div>

        <div class="filters-grid">
          <label class="field">
            <span>Buscar</span>
            <input
              v-model.trim="searchTerm"
              type="text"
              class="field-control"
              placeholder="Juguete, collar, SKU..."
              @keyup.enter="applyFilters"
            >
          </label>

          <label class="field">
            <span>Categoria</span>
            <select v-model="selectedCategory" class="field-control">
              <option value="">Todas</option>
              <option v-for="category in categories" :key="category.id" :value="category.id">
                {{ category.nombre }}{{ category.activo ? '' : ' (inactiva)' }}
              </option>
            </select>
          </label>

          <label class="field">
            <span>Estado</span>
            <select v-model="selectedStatus" class="field-control">
              <option value="todos">Todos</option>
              <option value="activos">Activos</option>
              <option value="inactivos">Inactivos</option>
            </select>
          </label>

          <div class="filters-actions">
            <button type="button" class="btn-enviar" @click="applyFilters">Aplicar</button>
            <button type="button" class="btn-secundario" @click="clearFilters">Limpiar</button>
          </div>
        </div>
      </section>

      <section class="inventory-shell list-card">
        <div class="list-header">
          <div>
            <span class="inventory-pill subtle">Catalogo</span>
            <h2>Articulos registrados</h2>
          </div>
          <span class="list-counter">{{ articles.length }} visibles</span>
        </div>

        <div v-if="error" class="inline-alert">{{ error }}</div>

        <div v-if="!articles.length" class="empty-state">
          <h3>No encontramos articulos con esos filtros</h3>
          <p>Prueba cambiando el estado, la categoria o el termino de busqueda.</p>
        </div>

        <div v-else class="article-table">
          <article
            v-for="article in articles"
            :key="article.id"
            class="article-row"
            :data-alert="articleAlertTone(article)"
          >
            <div class="article-main" @click="openArticleDetail(article.id)">
              <div class="article-thumb">
                <img v-if="article.imagen_url" :src="article.imagen_url" :alt="article.nombre">
                <span v-else>{{ article.nombre.slice(0, 2).toUpperCase() }}</span>
              </div>

              <div class="article-copy">
                <div class="article-title-row">
                  <h3>{{ article.nombre }}</h3>
                  <span class="article-badge" :data-tone="article.activo ? 'active' : 'inactive'">
                    {{ article.activo ? 'Activo' : 'Inactivo' }}
                  </span>
                  <span class="article-badge" :data-tone="articleAlertTone(article)">
                    {{ articleAlertLabel(article) }}
                  </span>
                </div>

                <p>{{ article.descripcion || 'Sin descripcion registrada para este articulo.' }}</p>

                <div class="article-meta">
                  <span><strong>Categoria:</strong> {{ article.categoria_nombre || 'Sin categoria' }}</span>
                  <span><strong>SKU:</strong> {{ article.sku || 'Sin SKU' }}</span>
                  <span><strong>Precio:</strong> {{ formatCurrency(article.precio) }}</span>
                  <span><strong>Stock:</strong> {{ article.stock }}</span>
                </div>
              </div>
            </div>

            <div class="article-actions">
              <button type="button" class="btn-secundario small" @click="openEditForm(article)">Editar</button>
              <button type="button" class="btn-secundario small" @click="openStockForm(article)">Stock</button>
              <button type="button" class="btn-enviar small alt" @click="toggleArticleStatus(article)">
                {{ article.activo ? 'Desactivar' : 'Activar' }}
              </button>
            </div>
          </article>
        </div>
      </section>

      <div v-if="toast" class="toast">{{ toast }}</div>

      <div v-if="isDetailOpen" class="modal-backdrop" @click.self="closeArticleDetail">
        <aside class="detail-drawer">
          <header class="drawer-header">
            <div>
              <span class="inventory-pill subtle">Detalle del articulo</span>
              <h2>{{ selectedArticle?.nombre || 'Cargando...' }}</h2>
            </div>
            <button type="button" class="close-button" @click="closeArticleDetail">Cerrar</button>
          </header>

          <div v-if="detailLoading" class="drawer-loading">
            <p>Estamos cargando la ficha del articulo y sus movimientos.</p>
          </div>

          <template v-else-if="selectedArticle">
            <div class="detail-top">
              <div class="detail-thumb">
                <img v-if="selectedArticle.imagen_url" :src="selectedArticle.imagen_url" :alt="selectedArticle.nombre">
                <span v-else>{{ selectedArticle.nombre.slice(0, 2).toUpperCase() }}</span>
              </div>

              <div class="detail-summary">
                <div class="detail-badges">
                  <span class="article-badge" :data-tone="selectedArticle.activo ? 'active' : 'inactive'">
                    {{ selectedArticle.activo ? 'Activo' : 'Inactivo' }}
                  </span>
                  <span class="article-badge" :data-tone="articleAlertTone(selectedArticle)">
                    {{ articleAlertLabel(selectedArticle) }}
                  </span>
                </div>

                <p>{{ selectedArticle.descripcion || 'Sin descripcion para este articulo.' }}</p>

                <div class="detail-grid">
                  <div><strong>Categoria</strong><span>{{ selectedArticle.categoria_nombre || 'Sin categoria' }}</span></div>
                  <div><strong>Precio</strong><span>{{ formatCurrency(selectedArticle.precio) }}</span></div>
                  <div><strong>Stock actual</strong><span>{{ selectedArticle.stock }}</span></div>
                  <div><strong>SKU</strong><span>{{ selectedArticle.sku || 'Sin SKU' }}</span></div>
                  <div><strong>Ultima actualizacion</strong><span>{{ formatDateTime(selectedArticle.updated_at) }}</span></div>
                  <div><strong>Categoria detalle</strong><span>{{ selectedArticle.categoria_descripcion || 'Sin descripcion' }}</span></div>
                </div>
              </div>
            </div>

            <div class="drawer-actions">
              <button type="button" class="btn-secundario" @click="openEditForm(selectedArticle)">Editar articulo</button>
              <button type="button" class="btn-enviar" @click="openStockForm(selectedArticle)">Registrar movimiento</button>
            </div>

            <section class="movements-card">
              <div class="movements-header">
                <div>
                  <span class="inventory-pill subtle">Historial</span>
                  <h3>Movimientos de inventario</h3>
                </div>
                <span>{{ selectedArticle.movimientos.length }} recientes</span>
              </div>

              <div v-if="!selectedArticle.movimientos.length" class="empty-mini">
                Este articulo todavia no registra movimientos adicionales.
              </div>

              <div v-else class="movements-list">
                <article v-for="movement in selectedArticle.movimientos" :key="movement.id" class="movement-row">
                  <div class="movement-main">
                    <div class="movement-title">
                      <strong>{{ formatMovementType(movement.tipo) }}</strong>
                      <span class="movement-badge">{{ movement.cantidad }} und</span>
                    </div>
                    <p>{{ movement.motivo || 'Sin motivo registrado.' }}</p>
                    <div class="movement-meta">
                      <span>Antes: {{ movement.stock_anterior ?? '-' }}</span>
                      <span>Despues: {{ movement.stock_nuevo ?? '-' }}</span>
                      <span>Fecha: {{ formatDateTime(movement.created_at) }}</span>
                      <span>
                        Admin:
                        {{ [movement.administrador_nombre, movement.administrador_apellido].filter(Boolean).join(' ') || 'Sistema' }}
                      </span>
                    </div>
                  </div>
                </article>
              </div>
            </section>
          </template>
        </aside>
      </div>

      <div v-if="isFormOpen" class="modal-backdrop" @click.self="closeForm">
        <section class="modal-card form-modal">
          <header class="modal-header">
            <div>
              <span class="inventory-pill subtle">{{ formMode === 'create' ? 'Nuevo articulo' : 'Editar articulo' }}</span>
              <h2>{{ formMode === 'create' ? 'Registra un articulo para venta' : 'Actualiza la informacion del articulo' }}</h2>
              <p class="modal-subcopy">
                Organiza mejor la ficha del producto y carga la imagen directamente desde el equipo de Sara.
              </p>
            </div>
            <button type="button" class="close-button" @click="closeForm">Cerrar</button>
          </header>

          <div class="form-layout">
            <div class="form-panel">
              <div class="form-grid article-form-grid">
                <label class="field">
                  <span>Categoria</span>
                  <select v-model="articleForm.categoriaId" class="field-control">
                    <option value="" disabled>Selecciona una categoria</option>
                    <option v-for="category in categories" :key="category.id" :value="category.id">
                      {{ category.nombre }}{{ category.activo ? '' : ' (inactiva)' }}
                    </option>
                  </select>
                </label>

                <label class="field">
                  <span>Nombre</span>
                  <input
                    v-model.trim="articleForm.nombre"
                    type="text"
                    class="field-control"
                    placeholder="Ej: Pelota texturizada"
                  >
                </label>

                <label class="field field-wide">
                  <span>Descripcion</span>
                  <textarea
                    v-model.trim="articleForm.descripcion"
                    rows="4"
                    class="field-control textarea-control"
                    placeholder="Describe el uso, material, tamano o beneficio del articulo"
                  ></textarea>
                </label>

                <label class="field">
                  <span>Precio</span>
                  <div class="field-shell">
                    <span class="field-prefix">$</span>
                    <input v-model="articleForm.precio" type="number" min="0" class="field-control" placeholder="0">
                  </div>
                </label>

                <label v-if="formMode === 'create'" class="field">
                  <span>Stock inicial</span>
                  <input v-model="articleForm.stock" type="number" min="0" class="field-control" placeholder="0">
                </label>

                <label v-else class="field">
                  <span>Stock actual</span>
                  <input :value="articleForm.stock" type="number" class="field-control" disabled>
                </label>

                <label class="field">
                  <span>SKU opcional</span>
                  <input v-model.trim="articleForm.sku" type="text" class="field-control" placeholder="JUG-PEL-001">
                </label>
              </div>
            </div>

            <aside class="upload-panel">
              <div class="upload-card">
                <div class="upload-header">
                  <div>
                    <span class="upload-eyebrow">Imagen del producto</span>
                    <strong>Sube una foto sin pegar enlaces</strong>
                  </div>
                  <span class="upload-chip">{{ selectedImageFile ? 'Nueva imagen' : formMode === 'edit' ? 'Actual' : 'Opcional' }}</span>
                </div>

                <div class="upload-preview" :class="{ empty: !currentFormImageUrl() }">
                  <img v-if="currentFormImageUrl()" :src="currentFormImageUrl()" alt="Vista previa del producto">
                  <div v-else class="upload-placeholder">
                    <strong>Arranca con una foto bonita del producto</strong>
                    <p>La imagen ayuda a identificar juguetes, collares y productos de cuidado mas rapido.</p>
                  </div>
                </div>

                <input
                  id="article-image-input"
                  ref="imageInputRef"
                  class="upload-native-input"
                  type="file"
                  accept="image/*"
                  @change="handleImageSelection"
                >

                <div class="upload-actions">
                  <label for="article-image-input" class="btn-secundario upload-button">
                    {{ selectedImageFile ? 'Cambiar imagen' : 'Cargar desde el equipo' }}
                  </label>
                  <button
                    v-if="selectedImageFile"
                    type="button"
                    class="btn-ghost"
                    @click="clearSelectedImage"
                  >
                    Quitar seleccion
                  </button>
                </div>

                <p class="upload-help">
                  Formatos sugeridos: JPG o PNG. Tamano maximo recomendado: 6 MB.
                  <span v-if="selectedImageFile">Archivo elegido: {{ selectedImageFile.name }}</span>
                </p>
              </div>

              <label class="check-field">
                <input v-model="articleForm.activo" type="checkbox">
                <span>Dejar este articulo activo y visible para operacion</span>
              </label>
            </aside>
          </div>

          <footer class="modal-actions">
            <button type="button" class="btn-secundario" @click="closeForm">Cancelar</button>
            <button type="button" class="btn-enviar" :disabled="!canSubmitArticleForm" @click="submitArticleForm">
              {{ saving ? 'Guardando...' : formMode === 'create' ? 'Crear articulo' : 'Guardar cambios' }}
            </button>
          </footer>
        </section>
      </div>

      <div v-if="isStockOpen" class="modal-backdrop" @click.self="closeStockForm">
        <section class="modal-card stock-modal">
          <header class="modal-header">
            <div>
              <span class="inventory-pill subtle">Movimiento de stock</span>
              <h2>Actualiza inventario sin perder el historial</h2>
            </div>
            <button type="button" class="close-button" @click="closeStockForm">Cerrar</button>
          </header>

          <div class="stock-context" v-if="stockArticlePreview">
            <strong>{{ stockArticlePreview.nombre }}</strong>
            <span>Stock actual: {{ stockArticlePreview.stock }}</span>
          </div>

          <div class="form-grid">
            <label class="field">
              <span>Tipo</span>
              <select v-model="stockForm.tipo" class="field-control">
                <option value="entrada">Entrada</option>
                <option value="salida">Salida</option>
                <option value="ajuste">Ajuste</option>
              </select>
            </label>

            <label v-if="stockForm.tipo !== 'ajuste'" class="field">
              <span>Cantidad</span>
              <input v-model="stockForm.cantidad" type="number" min="1" class="field-control" placeholder="1">
            </label>

            <label v-else class="field">
              <span>Stock objetivo</span>
              <input v-model="stockForm.stockObjetivo" type="number" min="0" class="field-control" placeholder="0">
            </label>

            <label class="field field-wide">
              <span>Motivo</span>
              <textarea
                v-model.trim="stockForm.motivo"
                rows="3"
                class="field-control textarea-control"
                placeholder="Ej: Llegada de mercancia, venta interna, conteo fisico..."
              ></textarea>
            </label>
          </div>

          <footer class="modal-actions">
            <button type="button" class="btn-secundario" @click="closeStockForm">Cancelar</button>
            <button type="button" class="btn-enviar" :disabled="!canSubmitStockForm" @click="submitStockForm">
              {{ saving ? 'Guardando...' : 'Registrar movimiento' }}
            </button>
          </footer>
        </section>
      </div>
      </template>
    </template>
  </main>
</template>

<style scoped>
.inventory-page {
  min-height: 100vh;
  padding: 32px 24px 64px;
  background:
    radial-gradient(circle at top left, rgba(255, 220, 236, 0.92), transparent 28%),
    radial-gradient(circle at top right, rgba(213, 236, 255, 0.88), transparent 24%),
    linear-gradient(180deg, #fff8fc 0%, #fffdf7 52%, #f8fbff 100%);
}

.inventory-shell {
  margin-left: calc(var(--platform-sidebar-width, 272px) + 24px);
  margin-bottom: 22px;
}

.hero-card,
.filters-card,
.list-card,
.state-card,
.modal-card,
.detail-drawer,
.summary-card {
  border-radius: 30px;
  border: 1px solid rgba(240, 195, 218, 0.85);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 18px 48px rgba(214, 132, 176, 0.12);
}

.hero-card {
  padding: 28px;
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: center;
}

.hero-copy {
  max-width: 760px;
}

.hero-copy h1,
.filters-top h2,
.list-header h2,
.modal-header h2,
.drawer-header h2 {
  margin: 8px 0 10px;
  color: #8f176e;
  font-size: clamp(1.6rem, 2vw, 2.3rem);
}

.hero-copy p,
.filters-helper,
.state-card p,
.article-copy p,
.detail-summary p,
.movement-row p {
  color: #6e5064;
  line-height: 1.7;
}

.hero-actions,
.filters-actions,
.modal-actions,
.drawer-actions,
.card-actions,
.article-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.inventory-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(255, 226, 239, 0.95);
  color: #af2f7f;
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.inventory-pill.subtle {
  background: rgba(243, 236, 255, 0.82);
  color: #704f92;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.summary-card {
  padding: 20px;
  display: grid;
  gap: 10px;
}

.summary-card span {
  color: #7d6578;
  font-size: 0.95rem;
}

.summary-card strong {
  color: #742058;
  font-size: 2rem;
}

.summary-card[data-tone='mint'] {
  background: linear-gradient(180deg, rgba(241, 255, 247, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='amber'] {
  background: linear-gradient(180deg, rgba(255, 249, 233, 0.98), rgba(255, 255, 255, 0.96));
}

.summary-card[data-tone='rose'] {
  background: linear-gradient(180deg, rgba(255, 238, 240, 0.98), rgba(255, 255, 255, 0.96));
}

.filters-card,
.list-card,
.state-card {
  padding: 24px;
}

.filters-top,
.list-header,
.movements-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: start;
}

.filters-grid,
.form-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.field,
.check-field {
  display: grid;
  gap: 8px;
}

.field-shell {
  position: relative;
}

.field-wide {
  grid-column: span 2;
}

.field span,
.check-field span {
  color: #6c5367;
  font-weight: 700;
}

.field-prefix {
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  color: #9a6a84;
  font-weight: 800;
  pointer-events: none;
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

.field-shell .field-control {
  padding-left: 36px;
}

.textarea-control {
  min-height: 110px;
  padding: 14px 16px;
  resize: vertical;
}

.field-control:focus {
  outline: none;
  border-color: rgba(206, 110, 169, 0.9);
  box-shadow: 0 0 0 4px rgba(240, 194, 222, 0.35);
  transform: translateY(-1px);
}

.check-field {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1px solid rgba(223, 188, 209, 0.92);
  background: rgba(255, 250, 253, 0.95);
}

.article-table {
  display: grid;
  gap: 14px;
}

.article-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: center;
  padding: 18px;
  border-radius: 24px;
  border: 1px solid rgba(234, 202, 221, 0.92);
  background: rgba(255, 253, 254, 0.95);
}

.article-row[data-alert='warning'] {
  border-color: rgba(239, 190, 83, 0.58);
  background: linear-gradient(180deg, rgba(255, 248, 232, 0.96), rgba(255, 255, 255, 0.94));
}

.article-row[data-alert='danger'] {
  border-color: rgba(228, 119, 130, 0.58);
  background: linear-gradient(180deg, rgba(255, 239, 241, 0.96), rgba(255, 255, 255, 0.94));
}

.article-main {
  display: flex;
  gap: 16px;
  align-items: start;
  cursor: pointer;
}

.article-thumb,
.detail-thumb {
  width: 86px;
  height: 86px;
  flex: 0 0 86px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255, 226, 239, 0.96), rgba(227, 238, 255, 0.92));
  display: grid;
  place-items: center;
  color: #8d2f6b;
  font-weight: 800;
  font-size: 1.05rem;
}

.article-thumb img,
.detail-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.article-copy,
.detail-summary,
.movement-main {
  min-width: 0;
}

.article-title-row,
.detail-badges,
.movement-title {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 8px;
}

.article-title-row h3 {
  margin: 0;
  color: #5e1d4a;
  font-size: 1.15rem;
}

.article-meta,
.detail-grid,
.movement-meta {
  display: flex;
  gap: 10px 18px;
  flex-wrap: wrap;
  color: #735a6c;
  font-size: 0.95rem;
}

.article-badge,
.movement-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
}

.article-badge[data-tone='active'] {
  background: rgba(222, 250, 232, 0.95);
  color: #227f53;
}

.article-badge[data-tone='inactive'] {
  background: rgba(244, 233, 239, 0.95);
  color: #876174;
}

.article-badge[data-tone='warning'],
.movement-badge {
  background: rgba(255, 239, 194, 0.98);
  color: #926314;
}

.article-badge[data-tone='danger'] {
  background: rgba(255, 220, 223, 0.98);
  color: #a33b47;
}

.article-badge[data-tone='healthy'] {
  background: rgba(227, 242, 255, 0.96);
  color: #296d9c;
}

.btn-enviar,
.btn-secundario,
.close-button {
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

.btn-enviar.alt {
  background: linear-gradient(135deg, #8f176e, #b02f80);
}

.btn-secundario,
.close-button {
  background: rgba(245, 238, 246, 0.95);
  color: #6d4f66;
  border: 1px solid rgba(224, 198, 217, 0.95);
}

.btn-ghost {
  min-height: 42px;
  padding: 0 14px;
  border-radius: 16px;
  border: 1px dashed rgba(197, 145, 178, 0.95);
  background: rgba(255, 248, 252, 0.92);
  color: #895b77;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}

.btn-enviar:hover,
.btn-secundario:hover,
.close-button:hover,
.btn-ghost:hover {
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

.inline-alert,
.empty-state,
.empty-mini,
.drawer-loading {
  margin-top: 16px;
  padding: 16px 18px;
  border-radius: 20px;
  background: rgba(255, 244, 247, 0.95);
  color: #7c4d63;
}

.list-counter {
  color: #7c6777;
  font-weight: 700;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(30, 19, 39, 0.34);
  backdrop-filter: blur(6px);
  z-index: 70;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  overflow-y: auto;
  padding: 24px;
}

.modal-card {
  width: min(860px, 100%);
  padding: 24px;
  max-height: calc(100vh - 48px);
  overflow: hidden;
}

.form-modal {
  width: min(980px, 100%);
  display: flex;
  flex-direction: column;
}

.stock-modal {
  display: flex;
  flex-direction: column;
}

.detail-drawer {
  width: min(820px, 100%);
  max-height: calc(100vh - 40px);
  overflow: auto;
  padding: 24px;
}

.modal-header,
.drawer-header {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: start;
  flex-shrink: 0;
}

.modal-subcopy {
  margin: 10px 0 0;
  max-width: 580px;
  color: #7d6273;
}

.form-layout {
  margin-top: 18px;
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.9fr);
  gap: 22px;
  align-items: start;
  overflow: auto;
  padding-right: 4px;
}

.form-panel,
.upload-card {
  padding: 20px;
  border-radius: 28px;
  border: 1px solid rgba(235, 209, 227, 0.92);
  background: rgba(255, 252, 254, 0.94);
  box-shadow: 0 18px 36px rgba(199, 144, 178, 0.12);
}

.article-form-grid {
  margin-top: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.upload-panel {
  display: grid;
  gap: 16px;
}

.upload-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: start;
}

.upload-eyebrow {
  display: inline-flex;
  margin-bottom: 6px;
  color: #9c5e82;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.upload-header strong {
  display: block;
  color: #5f214c;
  font-size: 1rem;
}

.upload-chip {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  background: rgba(245, 231, 241, 0.96);
  color: #8c5074;
  font-size: 0.8rem;
  font-weight: 800;
}

.upload-preview {
  margin-top: 18px;
  min-height: 250px;
  border-radius: 26px;
  overflow: hidden;
  border: 1px dashed rgba(215, 173, 199, 0.96);
  background:
    radial-gradient(circle at top, rgba(255, 225, 239, 0.76), transparent 34%),
    linear-gradient(180deg, rgba(255, 249, 253, 0.98), rgba(248, 251, 255, 0.96));
  display: grid;
  place-items: center;
}

.upload-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.upload-preview.empty {
  padding: 22px;
}

.upload-placeholder {
  max-width: 260px;
  text-align: center;
  color: #815c72;
}

.upload-placeholder strong {
  display: block;
  margin-bottom: 8px;
  color: #6f315a;
}

.upload-placeholder p,
.upload-help {
  margin: 0;
  line-height: 1.6;
}

.upload-native-input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.upload-actions {
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.upload-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
}

.upload-help {
  margin-top: 14px;
  color: #816174;
  font-size: 0.92rem;
}

.upload-help span {
  display: block;
  margin-top: 6px;
  color: #6c375f;
  font-weight: 700;
}

.detail-top {
  margin-top: 18px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 18px;
}

.detail-grid {
  margin-top: 14px;
}

.drawer-actions {
  margin: 18px 0;
}

.movements-card {
  padding: 18px;
  border-radius: 24px;
  border: 1px solid rgba(236, 211, 226, 0.92);
  background: rgba(255, 252, 254, 0.95);
}

.movements-list {
  display: grid;
  gap: 12px;
  margin-top: 14px;
}

.movement-row {
  padding: 16px;
  border-radius: 18px;
  border: 1px solid rgba(235, 210, 226, 0.86);
  background: rgba(255, 255, 255, 0.94);
}

.stock-context {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 18px;
  background: rgba(255, 246, 251, 0.96);
  color: #694d61;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.modal-actions {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid rgba(235, 209, 227, 0.92);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, 0.98) 24%);
  flex-shrink: 0;
  position: sticky;
  bottom: 0;
}

.form-modal .modal-actions,
.stock-modal .modal-actions {
  justify-content: flex-end;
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
  .summary-grid,
  .filters-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hero-card,
  .article-row {
    grid-template-columns: 1fr;
  }

  .article-actions {
    justify-content: start;
  }

  .form-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 980px) {
  .inventory-page {
    padding: 86px 18px 34px;
  }

  .inventory-shell {
    margin-left: 0;
  }

  .article-form-grid,
  .form-grid,
  .filters-grid {
    grid-template-columns: 1fr;
  }

  .field-wide {
    grid-column: span 1;
  }

  .modal-card,
  .detail-drawer {
    padding: 20px;
  }

  .modal-backdrop {
    padding: 14px;
  }

  .modal-card {
    max-height: calc(100vh - 28px);
  }

  .upload-preview {
    min-height: 220px;
  }
}

@media (max-width: 760px) {
  .summary-grid,
  .filters-grid,
  .detail-top {
    grid-template-columns: 1fr;
  }

  .field-wide {
    grid-column: span 1;
  }

  .filters-top,
  .list-header,
  .movements-header,
  .modal-header,
  .drawer-header,
  .stock-context {
    flex-direction: column;
  }

  .modal-actions {
    justify-content: stretch;
  }

  .modal-actions .btn-secundario,
  .modal-actions .btn-enviar {
    flex: 1 1 220px;
  }

  .article-main {
    flex-direction: column;
  }
}
</style>
