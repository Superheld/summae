<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * Brings an existing database up to the current schema (IMPL-065).
 *
 * Laravel runs a migration once. The one that creates the tables has run on every installation, so
 * nothing the installer learned since then ever reached one of them. The installer adds only what is
 * missing, which makes this the same call again. **Every later change of the schema needs a file like
 * this one**; `ServiceProviderTest` fails until it is there.
 */
return new class extends Migration {
    public function up(): void
    {
        SchemaInstaller::create(Schema::connection($this->connectionName()));
    }

    /** Nothing to undo: an added table or nullable column holds books by now. */
    public function down(): void
    {
    }

    private function connectionName(): ?string
    {
        $connection = config('summae.connection');

        return is_string($connection) ? $connection : null;
    }
};
