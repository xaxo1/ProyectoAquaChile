export class ErrorHttp extends Error {
  constructor(status, message, errores) {
    super(message);
    this.status = status;
    this.errores = errores;
  }
}
