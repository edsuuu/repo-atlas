<?php

namespace App\Http;

use App\Models\User;
use App\Models\{Post, Tag as Etiqueta};
use App\Especial\Coisa, App\Contratos\Pagavel;
use Illuminate\Http\Request;
use function App\ajuda;
// use App\Comentado;

#[Atributo]
final class UserController
{
    use \App\Traits\Auditavel;

    public function index(array $lista): string
    {
        $filtra = function () use ($lista) { return $lista; };

        return 'use App\Comentado;';
    }
}
