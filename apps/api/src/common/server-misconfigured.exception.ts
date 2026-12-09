import { ServiceUnavailableException } from "@nestjs/common";

export class ServerMisconfiguredException extends ServiceUnavailableException {}
