import type {
  DeepReadonly,
  Envium,
  FieldSpec,
  FlatKeys,
  InferSchema,
  ReadonlyEnv,
} from '../../src/types/index.js';
import { defineSchema } from '../../src/types/index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

const schema = defineSchema({
  PORT: { type: 'number', required: true },
  DEBUG: { type: 'boolean' },
  NAME: { type: 'string', default: 'app' },
  DB: {
    HOST: { type: 'string', required: true },
    PASSWORD: { type: 'string' },
  },
});

type Inferred = InferSchema<typeof schema>;

type _port = Expect<Equal<Inferred['PORT'], number>>;
type _debug = Expect<Equal<Inferred['DEBUG'], boolean | undefined>>;
type _name = Expect<Equal<Inferred['NAME'], string | undefined>>;
type _dbHost = Expect<Equal<Inferred['DB']['HOST'], string>>;
type _flatKeys = Expect<Equal<FlatKeys<typeof schema>, 'PORT' | 'DEBUG' | 'NAME' | 'DB_HOST' | 'DB_PASSWORD'>>;

// The inferred environment exposes schema keys plus the API.
declare const env: Envium<typeof schema>;
type _api = Expect<Equal<typeof env.activeMode, 'development' | 'production'>>;
type _value = Expect<Equal<typeof env.DB.HOST, string>>;

// ReadonlyEnv deep-freezes the inferred shape.
declare const readonlyEnv: ReadonlyEnv<typeof schema>;
type _readonly = Expect<Equal<typeof readonlyEnv.DB.HOST, string>>;

type Frozen = DeepReadonly<{ NESTED: { VALUE: string } }>;
type _deepReadonly = Expect<Equal<Frozen['NESTED']['VALUE'], string>>;

// Defaults must match their declared type.
const validDefault: FieldSpec = { type: 'number', default: 3000 };
void validDefault;

// @ts-expect-error a number default is not valid for a string field
const invalidDefault: FieldSpec = { type: 'string', default: 3000 };
void invalidDefault;

// @ts-expect-error the schema keys are the only valid flat keys
const invalidKey: FlatKeys<typeof schema> = 'DB_MISSING';
void invalidKey;
