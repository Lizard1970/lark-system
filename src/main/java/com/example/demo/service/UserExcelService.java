package com.example.demo.service;

import com.alibaba.excel.EasyExcel;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.example.demo.dto.UserExportDTO;
import com.example.demo.dto.UserImportDTO;
import com.example.demo.entity.User;
import jakarta.annotation.Resource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 用户 Excel 导入导出业务逻辑
 * <p>
 * 职责拆分：
 * - Controller 负责收参数、写 response（HTTP 相关）
 * - 本类负责查库、校验、入库（业务相关）
 */
@Slf4j
@Service
public class UserExcelService {

    /** 单次最多导入多少行，防止传个几万行的文件把内存/数据库打满 */
    private static final int MAX_ROWS = 5000;

    /** 批量入库每批大小，太大 PostgreSQL 单条 SQL 参数会过多 */
    private static final int BATCH_SIZE = 500;

    @Resource
    private UserService userService;

    @Resource
    private BCryptPasswordEncoder passwordEncoder;

    /**
     * 导出用：按条件查用户，转成 Excel 行模型
     *
     * @param username 用户名模糊查询，可为 null
     * @param userType 用户类型精确查询，可为 null
     */
    public List<UserExportDTO> listForExport(String username, Integer userType) {
        LambdaQueryWrapper<User> wrapper = new LambdaQueryWrapper<>();
        // 条件为空时不加这个 where，写法同分页接口
        wrapper.like(username != null && !username.isBlank(), User::getUsername, username);
        wrapper.eq(userType != null, User::getUserType, userType);
        wrapper.orderByDesc(User::getCreateTime);

        return userService.list(wrapper).stream()
                .map(UserExportDTO::from)   // User -> UserExportDTO
                .collect(Collectors.toList());
    }

    /**
     * 导入：读 Excel → 逐行校验 → 批量入库
     *
     * @return 汇总结果（总行数/成功/失败/错误明细），直接扔给前端展示
     */
    public Map<String, Object> importUsers(MultipartFile file) throws IOException {
        List<UserImportDTO> rows = readRows(file);

        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Excel 里没有数据行，请检查是否只填了表头");
        }
        if (rows.size() > MAX_ROWS) {
            throw new IllegalArgumentException("单次最多导入 " + MAX_ROWS + " 行，当前有 " + rows.size() + " 行");
        }

        // 1) 收集 Excel 里所有用户名，一次查库，避免每行查一次数据库（N+1 问题）
        Set<String> namesInExcel = rows.stream()
                .map(r -> r.getUsername() == null ? "" : r.getUsername().trim())
                .filter(name -> !name.isEmpty())
                .collect(Collectors.toSet());

        Set<String> existNames = namesInExcel.isEmpty()
                ? Set.of()
                : userService.lambdaQuery()
                    .in(User::getUsername, namesInExcel)
                    .list()
                    .stream()
                    .map(User::getUsername)
                    .collect(Collectors.toSet());

        List<User> toSave = new ArrayList<>();
        List<String> errors = new ArrayList<>();
        Set<String> seenInExcel = new HashSet<>();

        // 2) 逐行校验
        for (int i = 0; i < rows.size(); i++) {
            UserImportDTO row = rows.get(i);
            int lineNo = i + 2; // Excel 第 1 行是表头，数据从第 2 行开始

            String username = row.getUsername() == null ? "" : row.getUsername().trim();
            String password = row.getPassword() == null ? "" : row.getPassword().trim();
            Integer age = row.getAge();

            if (username.isEmpty()) {
                errors.add("第" + lineNo + "行：用户名不能为空");
                continue;
            }
            if (password.isEmpty()) {
                errors.add("第" + lineNo + "行：密码不能为空");
                continue;
            }
            if (age == null || age < 1 || age > 150) {
                errors.add("第" + lineNo + "行：年龄必须是 1~150 的数字，当前值=" + age);
                continue;
            }
            if (existNames.contains(username)) {
                errors.add("第" + lineNo + "行：用户名 " + username + " 数据库里已存在");
                continue;
            }
            if (!seenInExcel.add(username)) {
                errors.add("第" + lineNo + "行：用户名 " + username + " 在 Excel 里重复了");
                continue;
            }

            User user = new User();
            user.setUsername(username);
            // 密码必须加密后入库，和新增接口保持同一套规则，否则导入的用户登录不了
            user.setPassword(passwordEncoder.encode(password));
            user.setAge(age);
            // 类型没填默认 0（管理员），想改默认就改这里
            user.setUserType(row.getUserType() == null ? 0 : row.getUserType());
            // id 不设，交给数据库自增；createTime/updateTime 由 MyMetaObjectHandler 自动填充
            toSave.add(user);
        }

        // 3) 批量入库
        if (!toSave.isEmpty()) {
            userService.saveBatch(toSave, BATCH_SIZE);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("总行数", rows.size());
        result.put("成功条数", toSave.size());
        result.put("失败条数", errors.size());
        result.put("错误明细", errors);
        log.info("Excel 导入完成：总 {} 行，成功 {}，失败 {}", rows.size(), toSave.size(), errors.size());
        return result;
    }

    /**
     * 用 EasyExcel 把上传的文件读成 List
     * headRowNumber(1) 表示第 1 行是表头，数据从第 2 行开始
     */
    private List<UserImportDTO> readRows(MultipartFile file) throws IOException {
        try (InputStream in = file.getInputStream()) {
            return EasyExcel.read(in)
                    .head(UserImportDTO.class)  // 按表头名匹配到 DTO 字段
                    .sheet(0)                   // 只读第一个 sheet
                    .headRowNumber(1)
                    .doReadSync();              // 一次性读完（有行数上限兜底，所以可以这么用）
        }
    }
}
