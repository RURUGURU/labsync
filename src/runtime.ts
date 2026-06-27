import {ExecaRunner, LabsyncService, type Logger} from "./ops.js";

export function createService(logger: Logger = () => undefined): LabsyncService {
  return new LabsyncService(new ExecaRunner(), logger);
}
