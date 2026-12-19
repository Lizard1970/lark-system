package com.example.lark.controller;

import com.alibaba.excel.EasyExcel;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.example.lark.dto.UserExportDTO;
import com.example.lark.dto.UserImportDTO;
import com.example.lark.entity.Result;
import com.example.lark.entity.User;
import com.example.lark.service.UserExcelService;
import com.example.lark.service.UserService;
import com.example.lark.util.JwtUtil;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import com.baomidou.mybatisplus.core.metadata.IPage;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;


@Slf4j
@CrossOrigin(origins = "*")
@RestController
//@RequestMapping("/demo")
public class Controller {
    @Resource
    private UserService userService;
    @Resource
    private UserExcelService userExcelService;
    @Autowired
    private JwtUtil jwtUtil;
    @Autowired PasswordEncoder passwordEncoder;

    // 查询用户--分页查询
    @GetMapping("/user/page")
    public Result<Object> page(
            @RequestParam(defaultValue = "1") Integer pageNum,
            @RequestParam(defaultValue = "10") Integer pageSize,
            @RequestParam(required = false) String username,
            @RequestParam(required = false) Integer userType,
            @RequestParam(required = false) String sortFile,
            @RequestParam(required = false) String sortOrder
        ){
        Page<User> page = new Page<>(pageNum,pageSize);
        LambdaQueryWrapper<User> wrapper = new LambdaQueryWrapper<>();

        //用户名不为空、不是空白字符串才能模糊查询
        wrapper.like(username !=null && !username.isBlank(), User::getUsername,username);
        //userType不为null才筛选
        wrapper.eq(userType !=null,User::getUserType,userType);

        if (sortFile == null || sortFile.isBlank()) {
            wrapper.orderByDesc(User::getCreateTime);
        }else {
            boolean isAsc = "asc".equals(sortOrder);
            if ("createTime".equals(sortFile)){
                wrapper.orderBy(true, isAsc, User::getCreateTime);
            }else if ("age".equals(sortFile)){
                wrapper.orderBy(true,isAsc,User::getAge);
            }else {
                //传了非法字段，兜底
                wrapper.orderByDesc(User::getCreateTime);
            }
        }
        IPage<User> res  = userService.page(page,wrapper);
        return Result.success(res);
         }

         //查询用户--根据id
    @GetMapping("/user/{id}")
    public Result<User> getUserId(@PathVariable Long id) {
        User dbUser = userService.getById(id);
        return Result.success(dbUser);
    }


    //新增用户
    @PostMapping("/user/add")
    public Result<Object> addUser(@Valid @RequestBody User user){
        User newUser = userService.addUser(user);
        if (newUser != null){
            return Result.success("新增成功1："+newUser);
        }
        return Result.fail("新增失败!");
    }
    // 修改用户信息接口
    @PutMapping("/user/update")
    public Result<Object> updateUser(@RequestBody User user){
        //先查数据库的数据
        User dbUser = userService.getById(user.getId());
        if (dbUser == null){
            return  Result.fail("用户不存在");
        }
        //如果前端传来的密码是空的，不修改旧密码
        if (user.getPassword() == null || user.getPassword().trim().isEmpty()){
            user.setPassword(null);

        }else {
            //有新密码，加密
            user.setPassword(passwordEncoder.encode(user.getPassword()));
        }
        boolean b = userService.updateById(user);
        if (b){
            return Result.success("修改成功！");
        }
        return Result.fail("修改失败！");
    }

    //删除用户接口
    @DeleteMapping("/user/del/{id}")
    public Result<Object> delUser(@PathVariable Long id){
        boolean b = userService.removeById(id);
        if (b){
            return Result.success("删除成功！");
        }
        return Result.fail("删除失败！");
    }

    //登录接口
    @PostMapping("/user/login")
    public Result<String> login(@RequestBody User user) {
        // 去数据库查该用户
        User dbUser = userService.lambdaQuery()
                .eq(User::getUsername, user.getUsername())
                .one();
                System.out.print("数据库查到用户："+dbUser);
        if (dbUser == null) {
            return Result.fail("账号不存在");
        }
        //对比密码
        if (!passwordEncoder.matches(user.getPassword(),dbUser.getPassword())) {
            return Result.fail("密码错误！");
        }
        String token = jwtUtil.createToken(dbUser.getId());
        return Result.success(token);
    }

    // ==================== Excel 导出 ====================

    /**
     * 导出用户数据为 xlsx
     * 请求：GET /user/export?username=张&userType=1（两个参数都可省略，省略就是导出全部）
     * <p>
     * 注意：这个方法返回 void，因为文件是直接写进 response 输出流的，不能再用 Result 包一层。
     * 而且它也会被 AuthInterceptor 拦截，前端调用时必须带 Authorization 头。
     */
    @GetMapping("/user/export")
    public void exportUser(
            @RequestParam(required = false) String username,
            @RequestParam(required = false) Integer userType,
            HttpServletResponse response) {
        try {
            // 1) 查数据，转成 Excel 行模型
            List<UserExportDTO> list = userExcelService.listForExport(username, userType);

            // 2) 文件名带时间戳，避免重复下载互相覆盖
            String fileName = "用户数据_"
                    + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"))
                    + ".xlsx";
            prepareExcelResponse(response, fileName);

            // 3) 写文件：第一个参数输出流，第二个参数"每行长什么样"的类
            EasyExcel.write(response.getOutputStream(), UserExportDTO.class)
                    .sheet("用户数据")   // Excel 底部 sheet 标签名
                    .doWrite(list);      // 数据行
        } catch (Exception e) {
            // 导出失败时前端可能已经收到文件流，所以要把响应重置成 JSON 报错
            log.error("导出用户失败", e);
            writeErrorJson(response, "导出失败：" + e.getMessage());
        }
    }

    // ==================== 导入模板下载 ====================

    /**
     * 下载导入模板（只有表头，4 列：用户名 / 密码 / 年龄 / 用户类型）
     * 请求：GET /user/import-template
     */
    @GetMapping("/user/import-template")
    public void downloadImportTemplate(HttpServletResponse response) {
        try {
            prepareExcelResponse(response, "用户导入模板.xlsx");

            // 数据传空集合 → 只生成表头，用户照着表头填
            EasyExcel.write(response.getOutputStream(), UserImportDTO.class)
                    .sheet("用户导入模板")
                    .doWrite(List.of());
        } catch (Exception e) {
            log.error("下载导入模板失败", e);
            writeErrorJson(response, "下载模板失败：" + e.getMessage());
        }
    }

    // ==================== Excel 导入 ====================

    /**
     * 上传 xlsx 导入用户
     * 请求：POST /user/import  form-data，字段名必须叫 file
     * <p>
     * 返回示例：{"code":200,"msg":"操作成功","data":{"总行数":3,"成功条数":2,"失败条数":1,"错误明细":["第3行：用户名 xxx 数据库里已存在"]}}
     */
    @PostMapping("/user/import")
    public Result<Object> importUser(@RequestParam("file") MultipartFile file) {
        // 1) 空文件直接拒绝
        if (file == null || file.isEmpty()) {
            return Result.fail("请选择要导入的 Excel 文件");
        }
        // 2) 后缀白名单，避免传个压缩包/图片进来
        String originalName = file.getOriginalFilename();
        String lower = originalName == null ? "" : originalName.toLowerCase();
        if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
            return Result.fail("只支持 .xlsx / .xls 文件，当前：" + originalName);
        }
        try {
            Map<String, Object> result = userExcelService.importUsers(file);
            return Result.success(result);
        } catch (Exception e) {
            log.error("导入用户失败", e);
            return Result.fail("导入失败：" + e.getMessage());
        }
    }

    // ==================== 上面三个接口复用的小工具 ====================

    /**
     * 设置下载响应头
     * 中文文件名必须 URL 编码，否则浏览器下载出来是乱码
     */
    private void prepareExcelResponse(HttpServletResponse response, String fileName) {
        response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        response.setCharacterEncoding("utf-8");
        String encodedName = URLEncoder.encode(fileName, StandardCharsets.UTF_8).replace("+", "%20");
        response.setHeader("Content-Disposition", "attachment;filename*=utf-8''" + encodedName);
    }

    /** 导出中途出错：把响应重置成 JSON，避免前端收到半截损坏文件 */
    private void writeErrorJson(HttpServletResponse response, String msg) {
        try {
            response.reset();
            response.setContentType("application/json;charset=utf-8");
            new ObjectMapper().writeValue(response.getWriter(), Result.fail(msg));
        } catch (IOException ignored) {
            // 响应已提交给客户端，改不了了
        }
    }
}





