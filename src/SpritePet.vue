<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import tiger from './assets/tiger.webp'
import aqiang from './assets/aqiang.webp'
import jingjing from './assets/jingjing.webp'
import atlas from './assets/motions.json'

const props = defineProps({
  role: { type: String, required: true },
  motion: { type: String, default: 'idle' },
  playId: { type: Number, default: 0 },
  autoBlink: Boolean,
  pose: Number,
})

const sheets = { tiger, aqiang, jingjing }
const sheet = computed(() => atlas[props.role])
const row = ref(0)
const column = ref(0)
let timer

function rest() {
  row.value = sheet.value.motions.idle.row
  column.value = 0
  if (props.autoBlink) timer = setTimeout(() => play(sheet.value.motions.idle), 11_000)
}

function play(motion, index = 0) {
  row.value = motion.row
  column.value = motion.frames[index]
  const delay = Array.isArray(motion.delay) ? motion.delay[index] : motion.delay
  timer = setTimeout(() => {
    if (index + 1 < motion.frames.length) play(motion, index + 1)
    else rest()
  }, delay)
}

watch(() => [props.role, props.motion, props.playId, props.autoBlink, props.pose], () => {
  clearTimeout(timer)
  const motion = sheet.value.motions[props.motion]
  if (props.pose !== undefined) {
    row.value = motion.row
    column.value = props.pose
  } else if (motion && props.motion !== 'idle' && props.playId) {
    play(motion)
  } else {
    rest()
  }
}, { immediate: true })

onBeforeUnmount(() => clearTimeout(timer))

const spriteStyle = computed(() => ({
  backgroundImage: `url(${sheets[props.role]})`,
  backgroundSize: `${sheet.value.columns * 100}% ${sheet.value.rows * 100}%`,
  backgroundPosition: `${column.value / (sheet.value.columns - 1) * 100}% ${row.value / (sheet.value.rows - 1) * 100}%`,
}))
</script>

<template>
  <span class="pet-sprite" :style="spriteStyle" aria-hidden="true"></span>
</template>
