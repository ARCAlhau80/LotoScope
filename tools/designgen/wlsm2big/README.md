# wlsm2big (externo)

Fonte: https://github.com/WynandVStaden/covering-design-records (pasta `vktm/`, licença MIT).
Copiado apenas `wlsm2big.cpp` para referência/reprodutibilidade da otimização do L(60,6,6,4).

Executável usado nesta máquina (compilado com OpenMP):
`C:\Users\AR CALHAU\AppData\Local\Temp\opencode\wlsm2big_omp.exe`

Compilação (nesta máquina, usando o clang do dotnet + VS 2022):

```bat
call "C:\Program Files\Microsoft Visual Studio\2022\Community\Common7\Tools\VsDevCmd.bat" -arch=x64
set PATH=C:\Program Files\dotnet\packs\Microsoft.NET.Runtime.Emscripten.3.1.56.Sdk.win-x64\9.0.3\tools\bin;%PATH%
clang++.exe --driver-mode=cl /O2 /std:c++17 /EHsc /D_CRT_SECURE_NO_WARNINGS /openmp wlsm2big.cpp /Fe:wlsm2big_omp.exe /link /SUBSYSTEM:CONSOLE libomp.lib
```

Sem OpenMP: usar `omp_stub.h` como `omp.h` em um diretório de include e compilar sem `/openmp` (mais lento).

Uso: `wlsm2big v k t m b segundos seed init cands tenure targetB`
(ex.: `wlsm2big 60 6 4 6 8324 300 21 60-6-6-4_8324.txt 1000 5 8300`).
