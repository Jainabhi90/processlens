import { BlobDatasetService } from './blob-service';
import { getDatabase } from '../database';
import { DatasetService } from './local-service';
import { RemoteDatasetService, StorageUnavailableError } from './remote-service';
import { accountMode } from '../auth';
import { accountDatasetService } from './account-service';
export { DatasetService, OversizedUploadError } from './local-service';
export { StorageUnavailableError } from './remote-service';

const local = new DatasetService(getDatabase, process.env.NODE_ENV !== 'test');
const remote = new RemoteDatasetService(() => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new StorageUnavailableError();
  return { url, key };
});

// The choice is explicit. A broken remote store must never fall back to SQLite.
export const datasetService = accountMode() ? accountDatasetService : process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID
  ? new BlobDatasetService()
  : process.env.SUPABASE_URL || process.env.VERCEL ? remote : local;
export const defaultDatasetService = datasetService;
