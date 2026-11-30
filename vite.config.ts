import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 1つのHTMLファイルにまとめて出力する。インストール不要で、ダブルクリックでブラウザから開ける。
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
});
