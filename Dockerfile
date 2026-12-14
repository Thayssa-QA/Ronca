FROM docker.io/library/node:22-alpine AS frontend
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM docker.io/library/maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /src
COPY backend/pom.xml .
RUN mvn -B dependency:go-offline
COPY backend/src ./src
COPY --from=frontend /src/dist ./src/main/resources/static
RUN mvn -B package -DskipTests

FROM docker.io/library/eclipse-temurin:21-jre
WORKDIR /app
RUN mkdir -p /app/uploads && chown 10001:10001 /app/uploads
COPY --from=backend /src/target/ronca-1.0.0.jar ./ronca.jar
ENV TZ=America/Recife RONCA_STORAGE=/app/uploads
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/ronca.jar"]
