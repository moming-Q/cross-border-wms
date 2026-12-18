
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';

export default defineConfig({
  plugins: [
    vue(),
    Components({
      resolvers: [
        ElementPlusResolver({
          importStyle: 'css'
        })
      ]
    })
  ],

  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true
      }
    }
  },

  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return;
          }

          if (id.includes('element-plus')) {
            return 'element-plus';
          }

          if (
            id.includes('/@element-plus/') ||
            id.includes('element-plus/')
          ) {
            return 'element-plus';
          }

          if (id.includes('echarts')) {
            return 'echarts';
          }

          if (id.includes('axios')) {
            return 'axios';
          }

          if (
            id.includes('@vue/') ||
            id.includes('vue/') ||
            id.includes('vue-router')
          ) {
            return 'vue-vendor';
          }
        }
      }
    }
  }
});
