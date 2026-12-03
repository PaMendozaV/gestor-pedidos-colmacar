# Cambios realizados — Gestor de pedidos Colmacar

## Cambios incluidos

- Se retiró de la interfaz la tabla de reglas del autómata y se eliminó el endpoint público `/api/automata`. El motor de estados interno se conserva porque sigue controlando el flujo de pedidos y pagos.
- Se mejoró la consulta del pedido y el historial de actividad con nombres más claros para los eventos.
- La confirmación de entrega ahora utiliza un QR con un token aleatorio de 32 caracteres. El QR solo se habilita cuando el pedido está `EN_TRANSITO` y solo puede generarlo el cliente propietario.
- El panel de entregas permite escanear el QR con la cámara en navegadores compatibles con `BarcodeDetector`. Como alternativa, permite pegar el contenido leído por un lector QR.
- Se reemplazó la barra fija del total por un icono de carrito en el menú superior. Al abrirlo se muestran los productos, cantidades, controles para modificar/eliminar y el total estimado. El resumen y el botón de compra se ocultan cuando el carrito está vacío.
- El carrito local se limpia al regresar de una compra confirmada para evitar que se muestren productos ya comprados.
- El inicio de sesión redirige por rol: cliente a la tienda, administrador al panel y repartidor al panel de pedidos. También se corrige la ruta cuando alguien autenticado visita login o registro.
- El inicio de sesión busca el usuario sin distinguir mayúsculas/minúsculas.
- El registro valida contraseña, confirmación, usuario y correo antes de guardar. Los duplicados se comprueban sin distinguir mayúsculas/minúsculas. Una contraseña inválida o una confirmación distinta no genera inserciones en la base de datos.
- Después de registrarse correctamente, se redirige a `/login?registrado`.

## Base de datos y QR

Se agregó la migración Flyway `V4__qr_entrega.sql`. Al iniciar la aplicación con la base de datos PostgreSQL configurada, Flyway amplía `codigo_entrega` a 64 caracteres, elimina la restricción anterior de cuatro dígitos y renueva los tokens de pedidos existentes.

**Haz una copia de seguridad de la base de datos antes de iniciar esta versión.** La migración modifica el esquema y los tokens de entrega existentes.

## Ejecución

Requisitos: Java 17, Maven 3.9 y la configuración habitual de PostgreSQL de este proyecto.

```bash
mvn test
mvn spring-boot:run
```

Para usar el escáner QR con cámara, abre la aplicación en `localhost` o mediante HTTPS y concede permiso de cámara al navegador. Si el navegador no soporta `BarcodeDetector`, usa un lector QR externo y pega el texto leído.

## Verificación realizada en este entorno

- Se verificó la sintaxis de todos los archivos JavaScript con `node --check`.
- Se verificó que `pom.xml` sea XML válido.
- No fue posible ejecutar `mvn test` porque Maven no está instalado en el entorno de edición. Por eso, el proyecto debe probarse localmente con `mvn test` antes de desplegarlo.
