// Verificador exaustivo de L(v,k,k,t) via complemento (v <= 25).
// Uso: verificar_kigualm v k t arquivo.txt
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
using namespace std;

int main(int argc, char** argv) {
    if (argc < 5) { fprintf(stderr, "usage: v k t file\n"); return 2; }
    int v = atoi(argv[1]), k = atoi(argv[2]), t = atoi(argv[3]);
    const char* path = argv[4];
    if (v > 25 || k > v || t > k) { fprintf(stderr, "parametros invalidos\n"); return 2; }
    int s = v - k;
    int need = t + v - 2 * k; // |A n E| >= need nos complementos
    if (need <= 0) { printf("falhas=0 total=0 pior=%d\n", t); return 0; }
    if (need > s) { printf("impossivel: need=%d > s=%d\n", need, s); return 1; }
    int maxsw = s - need;
    uint32_t full = (v == 32) ? 0xFFFFFFFFu : ((1u << v) - 1u);
    vector<uint8_t> seen((size_t)1 << v, 0);
    FILE* f = fopen(path, "r");
    if (!f) { fprintf(stderr, "nao abriu %s\n", path); return 2; }
    int nb = 0;
    char line[1024];
    while (fgets(line, sizeof(line), f)) {
        int nums[32], n = 0; char* p = line;
        while (*p && n < 32) {
            while (*p && (*p < '0' || *p > '9')) ++p;
            if (!*p) break;
            int x = 0;
            while (*p >= '0' && *p <= '9') { x = x * 10 + (*p - '0'); ++p; }
            nums[n++] = x;
        }
        if (n == 0) continue;
        if (n != k) { fprintf(stderr, "bloco com %d numeros (esperado %d)\n", n, k); fclose(f); return 2; }
        uint32_t B = 0;
        for (int i = 0; i < k; ++i) {
            int b = nums[i] - 1;
            if (b < 0 || b >= v || ((B >> b) & 1u)) { fprintf(stderr, "bloco invalido\n"); fclose(f); return 2; }
            B |= (1u << b);
        }
        uint32_t A = full ^ B;
        seen[A] = 1;
        // posicoes de A e de B
        int pa[26], pb[26], na = 0, nb_ = 0;
        for (int i = 0; i < v; ++i) { if ((A >> i) & 1u) pa[na++] = i; else pb[nb_++] = i; }
        // marcar trocas q=1..maxsw (maxsw <=3 para T>=12, k<=15)
        if (maxsw >= 1) {
            for (int a1 = 0; a1 < na; ++a1) for (int b1 = 0; b1 < nb_; ++b1)
                seen[A ^ (1u << pa[a1]) ^ (1u << pb[b1])] = 1;
        }
        if (maxsw >= 2) {
            for (int a1 = 0; a1 < na; ++a1) for (int a2 = a1 + 1; a2 < na; ++a2)
                for (int b1 = 0; b1 < nb_; ++b1) for (int b2 = b1 + 1; b2 < nb_; ++b2)
                    seen[A ^ (1u << pa[a1]) ^ (1u << pa[a2]) ^ (1u << pb[b1]) ^ (1u << pb[b2])] = 1;
        }
        if (maxsw >= 3) {
            for (int a1 = 0; a1 < na; ++a1) for (int a2 = a1 + 1; a2 < na; ++a2) for (int a3 = a2 + 1; a3 < na; ++a3)
                for (int b1 = 0; b1 < nb_; ++b1) for (int b2 = b1 + 1; b2 < nb_; ++b2) for (int b3 = b2 + 1; b3 < nb_; ++b3)
                    seen[A ^ (1u << pa[a1]) ^ (1u << pa[a2]) ^ (1u << pa[a3]) ^ (1u << pb[b1]) ^ (1u << pb[b2]) ^ (1u << pb[b3])] = 1;
        }
        if (maxsw > 3) { fprintf(stderr, "maxsw=%d nao suportado\n", maxsw); fclose(f); return 2; }
        ++nb;
    }
    fclose(f);
    // enumerar todos os s-subconjuntos de [0..v) via Gosper
    uint32_t x = (1u << s) - 1u;
    uint64_t total = 0, falhas = 0;
    while (x < (1u << v)) {
        ++total;
        if (!seen[x]) ++falhas;
        uint32_t c = x & (~x + 1u);
        uint32_t r = x + c;
        if (r == 0) break;
        x = (((r ^ x) >> 2) / c) | r;
        if (x == 0) break;
    }
    printf("blocos=%d alvos=%llu falhas=%llu pior=%d\n", nb, (unsigned long long)total, (unsigned long long)falhas, falhas ? 0 : t);
    return falhas ? 1 : 0;
}
