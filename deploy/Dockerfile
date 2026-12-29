# The public site: one built file, the page and the app (npm run build:site). Nothing is fetched or installed here.
FROM node:24.21-trixie-slim
WORKDIR /app
COPY . .
USER node
EXPOSE 5180
HEALTHCHECK --interval=10s --timeout=6s --start-period=20s --retries=3 CMD ["node", "site.js", "ask", "health"]
CMD ["node", "site.js"]
