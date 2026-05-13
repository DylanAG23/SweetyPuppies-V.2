<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

type BreedOption = {
  value: string
  label: string
  icon?: string | null
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: BreedOption[]
    placeholder?: string
    searchPlaceholder?: string
    disabled?: boolean
  }>(),
  {
    placeholder: 'Selecciona una raza',
    searchPlaceholder: 'Busca una raza...',
    disabled: false,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const rootRef = ref<HTMLElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)
const isOpen = ref(false)
const searchTerm = ref('')

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

const selectedOption = computed(() => {
  return props.options.find((option) => option.value === props.modelValue) ?? null
})

const legacyOption = computed<BreedOption | null>(() => {
  if (!props.modelValue || selectedOption.value) {
    return null
  }

  return {
    value: props.modelValue,
    label: `${props.modelValue} (registro actual)`,
    icon: null,
  }
})

const allOptions = computed(() => {
  return legacyOption.value ? [legacyOption.value, ...props.options] : props.options
})

const filteredOptions = computed(() => {
  const query = normalizeText(searchTerm.value)
  if (!query) {
    return allOptions.value
  }

  return allOptions.value.filter((option) => normalizeText(option.label).includes(query))
})

const selectedLabel = computed(() => selectedOption.value?.label || legacyOption.value?.label || props.placeholder)

function closeDropdown() {
  isOpen.value = false
  searchTerm.value = ''
}

function openDropdown() {
  if (props.disabled) {
    return
  }

  isOpen.value = true
}

function toggleDropdown() {
  if (isOpen.value) {
    closeDropdown()
    return
  }

  openDropdown()
}

function selectOption(option: BreedOption) {
  emit('update:modelValue', option.value)
  closeDropdown()
}

function clearSelection() {
  emit('update:modelValue', '')
  closeDropdown()
}

function handleDocumentClick(event: MouseEvent) {
  if (!rootRef.value) {
    return
  }

  const target = event.target
  if (target instanceof Node && !rootRef.value.contains(target)) {
    closeDropdown()
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentClick)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleDocumentClick)
})

watch(isOpen, async (open) => {
  if (open) {
    await nextTick()
    searchInputRef.value?.focus()
  }
})
</script>

<template>
  <div ref="rootRef" class="breed-select" :class="{ open: isOpen, disabled: props.disabled }">
    <div class="breed-select-surface">
      <button v-if="!isOpen" type="button" class="breed-select-trigger" :disabled="props.disabled" @click="toggleDropdown">
        <span class="breed-select-value" :class="{ placeholder: !modelValue }">{{ selectedLabel }}</span>
        <span class="breed-select-chevron" aria-hidden="true">▾</span>
      </button>

      <div v-else class="breed-select-panel">
        <div class="breed-select-search-wrap">
          <input
            ref="searchInputRef"
            v-model.trim="searchTerm"
            type="search"
            class="breed-select-search"
            :placeholder="searchPlaceholder"
          >
          <button type="button" class="breed-select-close" @click="closeDropdown">▴</button>
        </div>

        <div class="breed-select-actions">
          <button type="button" class="breed-link" @click="clearSelection">Sin definir</button>
          <span>{{ filteredOptions.length }} opciones</span>
        </div>

        <div class="breed-select-list">
          <button
            v-for="option in filteredOptions"
            :key="option.value"
            type="button"
            class="breed-select-option"
            :class="{ active: option.value === modelValue }"
            @click="selectOption(option)"
          >
            <span>{{ option.label }}</span>
          </button>

          <div v-if="!filteredOptions.length" class="breed-select-empty">
            No encontramos una raza con esa busqueda.
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.breed-select {
  position: relative;
}

.breed-select-surface {
  border-radius: 18px;
  border: 1px solid rgba(223, 188, 209, 0.92);
  background: rgba(255, 251, 254, 0.95);
  box-sizing: border-box;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.breed-select-trigger {
  width: 100%;
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 16px;
  text-align: left;
  border: none;
  background: transparent;
  color: #513748;
  font: inherit;
  cursor: pointer;
}

.breed-select-panel {
  display: grid;
  gap: 12px;
  padding: 12px;
}

.breed-select-search-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.breed-select-search {
  width: 100%;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 14px;
  border: 1px solid rgba(223, 188, 209, 0.92);
  background: rgba(255, 255, 255, 0.98);
  color: #513748;
  font: inherit;
}

.breed-select.disabled .breed-select-trigger {
  cursor: not-allowed;
  opacity: 0.65;
}

.breed-select.open .breed-select-surface,
.breed-select-search:focus,
.breed-select-trigger:focus-visible {
  outline: none;
  border-color: rgba(206, 110, 169, 0.9);
  box-shadow: 0 0 0 4px rgba(240, 194, 222, 0.35);
  transform: translateY(-1px);
}

.breed-select-value.placeholder {
  color: #8f7a88;
}

.breed-select-chevron {
  color: #8f176e;
  font-size: 0.82rem;
}

.breed-select-close {
  min-width: 40px;
  width: 40px;
  height: 40px;
  border-radius: 14px;
  border: 1px solid rgba(223, 188, 209, 0.92);
  background: rgba(255, 250, 253, 0.96);
  color: #8f176e;
  font: inherit;
  cursor: pointer;
}

.breed-select-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: #7b6578;
  font-size: 0.84rem;
}

.breed-link {
  border: none;
  background: transparent;
  color: #8f176e;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}

.breed-select-list {
  max-height: 220px;
  overflow-y: auto;
  display: grid;
  gap: 8px;
  padding-right: 4px;
}

.breed-select-option {
  border: 1px solid rgba(234, 212, 225, 0.92);
  background: rgba(255, 250, 253, 0.96);
  border-radius: 16px;
  min-height: 44px;
  padding: 0 14px;
  text-align: left;
  color: #5f214c;
  font: inherit;
  cursor: pointer;
  transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease;
}

.breed-select-option:hover,
.breed-select-option.active {
  border-color: rgba(206, 110, 169, 0.9);
  background: rgba(255, 238, 247, 0.98);
  transform: translateY(-1px);
}

.breed-select-empty {
  padding: 10px 4px 2px;
  color: #7d6879;
  font-size: 0.92rem;
}
</style>
