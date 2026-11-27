ifeq ($(OS),Windows_NT)
GRADLE := gradlew.bat
else
GRADLE := ./gradlew
endif

.PHONY: build openapi

build:
	@echo [build] Собираем проект и запускаем тесты...
	$(GRADLE) build test --rerun
	@echo [build] Сборка завершена, тесты прошли.

openapi:
	@echo [openapi] Форматируем файлы TypeSpec и генерируем openapi.yaml...
	$(GRADLE) generateOpenApi --rerun
	@echo [openapi] Спецификация готова в src/main/resources/openapi/openapi.yaml
